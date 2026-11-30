import { NextResponse } from 'next/server'
import { getAuthenticatedUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { categoriesForRole } from '@/lib/roles'

export const runtime = 'nodejs'

type SaleItem = {
  sku: string | null
  description: string
  quantity: number
  unitPrice: number
  discountAmount: number
  lineTotal: number
}

type SalePayment = {
  method: 'cash' | 'card' | 'transfer'
  amount: number
  tenderCurrency?: 'MXN' | 'USD'
  tenderAmount?: number
}

type SaleBody = {
  folio: string
  subtotal: number
  discountAmount: number
  total: number
  payersCount: number
  items: SaleItem[]
  payments: SalePayment[]
}

export async function POST(request: Request) {
  let body: SaleBody
  try {
    body = await request.json() as SaleBody
  } catch {
    return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 })
  }
  if (!body.folio || !Array.isArray(body.items) || body.items.length === 0 || !Array.isArray(body.payments) || body.payments.length === 0) {
    return NextResponse.json({ error: 'Venta incompleta' }, { status: 400 })
  }
  if (body.payments.some((payment) => (
    !payment
    || (payment.method !== 'cash' && payment.method !== 'card' && payment.method !== 'transfer')
    || typeof payment.amount !== 'number'
    || !Number.isFinite(payment.amount)
    || payment.amount <= 0
    || (payment.tenderCurrency !== undefined && payment.tenderCurrency !== 'MXN' && payment.tenderCurrency !== 'USD')
    || (payment.tenderCurrency === 'USD' && (
      payment.method !== 'cash'
      || typeof payment.tenderAmount !== 'number'
      || !Number.isFinite(payment.tenderAmount)
      || payment.tenderAmount <= 0
    ))
  ))) {
    return NextResponse.json({ error: 'Los datos del pago son inválidos' }, { status: 400 })
  }

  const user = await getAuthenticatedUser()
  if (!user) return NextResponse.json({ error: 'Inicia sesión para registrar ventas' }, { status: 401 })
  const allowedCategories = categoriesForRole(user.role)
  if (allowedCategories && body.items.some((item) => !item.sku)) {
    return NextResponse.json({ error: 'Este punto de venta solo permite productos de su categoría asignada' }, { status: 403 })
  }

  let client: Awaited<ReturnType<typeof db.connect>> | undefined
  try {
    client = await db.connect()
    await client.query('BEGIN')
    const cashSession = await client.query<{ id: string }>(`
      SELECT id
      FROM app.cash_sessions
      WHERE register_id = (
        SELECT id
        FROM app.cash_registers
        WHERE active = true
        ORDER BY created_at
        LIMIT 1
      )
        AND status = 'open'
        AND ($2::boolean IS FALSE OR opened_by = $1)
      ORDER BY (opened_by = $1) DESC, opened_at DESC
      LIMIT 1
      FOR UPDATE
    `, [user.id, allowedCategories !== null])
    if (cashSession.rowCount === 0) {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'No hay un turno abierto en la caja para registrar la venta' }, { status: 409 })
    }

    const sale = await client.query<{ id: string }>(`
      INSERT INTO app.sales (folio, cash_session_id, cashier_id, subtotal, discount_amount, tax_amount, total, payers_count)
      VALUES ($1, $2, $3, $4, $5, 0, $6, $7)
      RETURNING id
    `, [
      body.folio,
      cashSession.rows[0].id,
      user.id,
      body.subtotal,
      body.discountAmount,
      body.total,
      Math.max(1, body.payersCount || 1),
    ])

    for (const item of body.items) {
      let productId: string | null = null
      if (item.sku) {
        const product = await client.query<{ id: string; stock: string; track_stock: boolean; category: string; active: boolean }>(`
          SELECT p.id, p.stock, p.track_stock, c.name AS category, p.active
          FROM app.products p
          JOIN app.product_categories c ON c.id = p.category_id
          WHERE p.sku = $1
          FOR UPDATE OF p
        `,
          [item.sku],
        )
        if (product.rowCount === 0) throw new Error(`Producto no encontrado: ${item.sku}`)
        if (!product.rows[0].active) throw new Error(`Producto no disponible: ${item.sku}`)
        if (allowedCategories && !allowedCategories.some((category) => category === product.rows[0].category)) {
          await client.query('ROLLBACK')
          return NextResponse.json({ error: 'Este punto de venta solo permite productos de su categoría asignada' }, { status: 403 })
        }
        productId = product.rows[0].id
        if (product.rows[0].track_stock) {
          const stockBefore = Number(product.rows[0].stock)
          const reserved = await client.query<{ quantity: string }>(`
            SELECT COALESCE(SUM(i.quantity), 0) AS quantity
            FROM app.open_account_items i
            JOIN app.open_accounts a ON a.id = i.account_id
            WHERE i.product_id = $1 AND a.status = 'open'
          `, [productId])
          const availableStock = stockBefore - Number(reserved.rows[0].quantity)
          if (availableStock < item.quantity) {
            throw new Error(`Existencias insuficientes para ${item.description}`)
          }
          const stockAfter = stockBefore - item.quantity
          await client.query('UPDATE app.products SET stock = $1, updated_at = now() WHERE id = $2', [stockAfter, productId])
          await client.query(`
            INSERT INTO app.inventory_movements
              (product_id, user_id, movement_type, quantity, stock_before, stock_after, reference_type, reference_id)
            VALUES ($1, $2, 'sale', $3, $4, $5, 'sale', $6)
          `, [productId, user.id, item.quantity, stockBefore, stockAfter, sale.rows[0].id])
        }
      }
      await client.query(`
        INSERT INTO app.sale_items
          (sale_id, product_id, description, sku, quantity, unit_price, discount_amount, line_total)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [sale.rows[0].id, productId, item.description, item.sku, item.quantity, item.unitPrice, item.discountAmount, item.lineTotal])
    }

    for (const payment of body.payments) {
      const tenderCurrency = payment.method === 'cash' && payment.tenderCurrency === 'USD' ? 'USD' : 'MXN'
      await client.query(`
        INSERT INTO app.sale_payments
          (sale_id, payment_method, amount, tender_currency, tender_amount)
        VALUES ($1, $2, $3, $4, $5)
      `, [
        sale.rows[0].id,
        payment.method,
        payment.amount,
        tenderCurrency,
        tenderCurrency === 'USD' ? payment.tenderAmount ?? payment.amount : payment.amount,
      ])
    }

    await client.query('COMMIT')
    return NextResponse.json({ id: sale.rows[0].id, folio: body.folio }, { status: 201 })
  } catch (error) {
    if (client) await client.query('ROLLBACK')
    const message = error instanceof Error ? error.message : 'No se pudo registrar la venta'
    return NextResponse.json({ error: message }, { status: client ? 400 : 503 })
  } finally {
    client?.release()
  }
}

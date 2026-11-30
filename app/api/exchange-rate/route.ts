import { NextResponse } from 'next/server'
import { getAuthenticatedUser } from '@/lib/auth'
import { db } from '@/lib/db'

export const runtime = 'nodejs'

const SETTING_KEY = 'usd_exchange_rate'

type ExchangeRateRow = {
  rate: string | null
  updatedAt: Date
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser()
    if (!user) return NextResponse.json({ error: 'Inicia sesión para consultar el tipo de cambio' }, { status: 401 })

    const result = await db.query<ExchangeRateRow>(`
      SELECT setting_value->>'rate' AS rate, updated_at AS "updatedAt"
      FROM app.settings
      WHERE setting_key = $1
    `, [SETTING_KEY])
    const setting = result.rows[0]
    const rate = setting?.rate == null ? null : Number(setting.rate)
    if (rate !== null && (!Number.isFinite(rate) || rate <= 0)) {
      throw new Error('El tipo de cambio guardado en la base de datos no es válido')
    }

    return NextResponse.json({
      rate,
      updatedAt: setting ? new Date(setting.updatedAt).toISOString() : null,
      canEdit: user.role === 'admin',
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('GET /api/exchange-rate failed', error)
    return NextResponse.json({ error: 'No se pudo consultar el tipo de cambio' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getAuthenticatedUser()
    if (!user) return NextResponse.json({ error: 'Inicia sesión para continuar' }, { status: 401 })
    if (user.role !== 'admin') {
      return NextResponse.json({ error: 'No tienes permiso para modificar el tipo de cambio' }, { status: 403 })
    }

    let body: { rate?: unknown }
    try {
      body = await request.json() as { rate?: unknown }
    } catch {
      return NextResponse.json({ error: 'Envía un tipo de cambio válido' }, { status: 400 })
    }
    if (typeof body.rate !== 'number' || !Number.isFinite(body.rate) || body.rate <= 0) {
      return NextResponse.json({ error: 'El tipo de cambio debe ser un número mayor que cero' }, { status: 400 })
    }

    const result = await db.query<ExchangeRateRow>(`
      INSERT INTO app.settings (setting_key, setting_value)
      VALUES ($1, jsonb_build_object('rate', $2::numeric))
      ON CONFLICT (setting_key) DO UPDATE
        SET setting_value = EXCLUDED.setting_value
      RETURNING setting_value->>'rate' AS rate, updated_at AS "updatedAt"
    `, [SETTING_KEY, body.rate])
    return NextResponse.json({
      rate: Number(result.rows[0].rate),
      updatedAt: new Date(result.rows[0].updatedAt).toISOString(),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('PUT /api/exchange-rate failed', error)
    return NextResponse.json({ error: 'No se pudo guardar el tipo de cambio' }, { status: 500 })
  }
}

'use client'

import {
  Banknote,
  CreditCard,
  Minus,
  Plus,
  Printer,
  ScanLine,
  Search,
  ShoppingCart,
  Trash2,
  ArrowLeftRight,
  X,
  ClipboardList,
  CheckCircle2,
  Receipt,
  UserRound,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { currency, type Product } from '@/lib/data'
import { categoriesForRole, type AuthRole } from '@/lib/roles'
import { cn } from '@/lib/utils'

type CartItem = {
  key: string
  nombre: string
  precio: number
  cantidad: number
  courtRental?: boolean
  /** timestamp used to trigger the slide-in animation per item */
  addedAt: number
}

type VentaTurno = {
  id: string
  folio: string
  hora: string
  fecha: string
  total: number
  metodo: MetodoPago | 'Mixto'
  items: number
  pagadores: number
  pagos: Pago[]
}

const categorias = ['Todos', 'Bebidas', 'Snacks', 'Licuados', 'Equipo', 'Ropa', 'Servicios'] as const
type Categoria = (typeof categorias)[number]
type MetodoPago = 'Efectivo' | 'Tarjeta' | 'Transferencia'
type PaymentCurrency = 'MXN' | 'USD'
type PanelTab = 'carrito' | 'cuentas' | 'tickets'
type Pago = {
  id: string
  metodo: MetodoPago
  monto: number
  tenderCurrency?: PaymentCurrency
  tenderAmount?: number
}
type OpenAccountItem = {
  id: string
  productId: string | null
  sku: string | null
  description: string
  quantity: number
  unitPrice: number
  discountAmount: number
  lineTotal: number
}
type OpenAccountPayment = {
  id: string
  method: 'cash' | 'card' | 'transfer'
  amount: number
  tenderCurrency: PaymentCurrency
  tenderAmount: number
}
type OpenAccount = {
  id: string
  customerName: string
  createdAt: string
  total: number
  items: OpenAccountItem[]
  payments: OpenAccountPayment[]
}
type DetalleTicket = { nombre: string; cantidad: number; precio: number; importe: number }
type TicketImprimible = {
  folio: string
  fecha: string
  hora: string
  subtotal: number
  descuento: number
  total: number
  pagadores: number
  items: DetalleTicket[]
  pagos: Pago[]
}
type CashSessionResponse = {
  id: string
  register: string
  openedAt: string
  openingAmount: number
  total: number
  totals: { cash: number; card: number; transfer: number; cashUsd: number }
  sales: {
    id: string
    folio: string
    soldAt: string
    total: number
    items: number
    payments: {
      method: 'cash' | 'card' | 'transfer'
      amount: number
      tenderCurrency: PaymentCurrency
      tenderAmount: number
    }[]
  }[]
}
type CutResponse = CashSessionResponse & {
  closedAt: string
  closingCash: number
  expectedCash: number
  difference: number
}

function formatReceiptDateTime(value: string) {
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Mexico_City',
  }).format(new Date(value))
}

function usdCurrency(value: number) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(value)
}

type PosDraft = {
  cart: CartItem[]
  descuento: number
  metodo: MetodoPago
  cashCurrency?: PaymentCurrency
  cashCurrencies?: PaymentCurrency[]
  recibido: string
  recibidoUsd?: string
  paymentAmount: string
  payments: Pago[]
  splitPeople: string
  splitEnabled: boolean
}

function isOutOfStock(product: Product) {
  return product.tipo === 'Inventario' && product.existencias <= 0
}

function isCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<CartItem>
  return typeof item.key === 'string'
    && typeof item.nombre === 'string'
    && typeof item.precio === 'number'
    && Number.isFinite(item.precio)
    && item.precio >= 0
    && typeof item.cantidad === 'number'
    && Number.isFinite(item.cantidad)
    && item.cantidad > 0
    && typeof item.addedAt === 'number'
    && Number.isFinite(item.addedAt)
}

function isPago(value: unknown): value is Pago {
  if (!value || typeof value !== 'object') return false
  const payment = value as Partial<Pago>
  return typeof payment.id === 'string'
    && (payment.metodo === 'Efectivo' || payment.metodo === 'Tarjeta' || payment.metodo === 'Transferencia')
    && typeof payment.monto === 'number'
    && Number.isFinite(payment.monto)
    && payment.monto > 0
    && (payment.tenderCurrency === undefined || payment.tenderCurrency === 'MXN' || payment.tenderCurrency === 'USD')
    && (payment.tenderAmount === undefined || (typeof payment.tenderAmount === 'number'
      && Number.isFinite(payment.tenderAmount) && payment.tenderAmount > 0))
}

function toPago(payment: OpenAccountPayment): Pago {
  return {
    id: payment.id,
    metodo: payment.method === 'cash' ? 'Efectivo' : payment.method === 'card' ? 'Tarjeta' : 'Transferencia',
    monto: payment.amount,
    tenderCurrency: payment.tenderCurrency,
    tenderAmount: payment.tenderAmount,
  }
}

function isPosDraft(value: unknown): value is PosDraft {
  if (!value || typeof value !== 'object') return false
  const draft = value as Partial<PosDraft>
  return Array.isArray(draft.cart)
    && draft.cart.every(isCartItem)
    && typeof draft.descuento === 'number'
    && Number.isFinite(draft.descuento)
    && draft.descuento >= 0
    && draft.descuento <= 100
    && (draft.metodo === 'Efectivo' || draft.metodo === 'Tarjeta' || draft.metodo === 'Transferencia')
    && (draft.cashCurrency === undefined || draft.cashCurrency === 'MXN' || draft.cashCurrency === 'USD')
    && (draft.cashCurrencies === undefined || (Array.isArray(draft.cashCurrencies) && draft.cashCurrencies.length > 0
      && draft.cashCurrencies.every((currencyCode) => currencyCode === 'MXN' || currencyCode === 'USD')))
    && typeof draft.recibido === 'string'
    && (draft.recibidoUsd === undefined || typeof draft.recibidoUsd === 'string')
    && typeof draft.paymentAmount === 'string'
    && Array.isArray(draft.payments)
    && draft.payments.every(isPago)
    && typeof draft.splitPeople === 'string'
    && typeof draft.splitEnabled === 'boolean'
}

const SALES_STORAGE_KEY = 'lc-sales'
const FOLIO_SEQUENCE_KEY = 'lc-folio-sequence-v2'
const SETTINGS_KEY = 'lc-settings'
const POS_DRAFT_KEY = 'lc-pos-draft-v1'

export function PosTerminal({ role }: { role: AuthRole }) {
  const allowedCategories = categoriesForRole(role)
  const visibleCategories: readonly Categoria[] = allowedCategories
    ? allowedCategories.length > 1 ? ['Todos', ...allowedCategories] : allowedCategories
    : categorias
  const draftStorageKey = `${POS_DRAFT_KEY}-${role}`
  const [products, setProducts] = useState<Product[]>([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [productsError, setProductsError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [categoria, setCategoria] = useState<Categoria>(
    allowedCategories?.length === 1 ? allowedCategories[0] : 'Todos',
  )
  const [cart, setCart] = useState<CartItem[]>([])
  const [descuento, setDescuento] = useState(0)
  const [metodo, setMetodo] = useState<MetodoPago>('Efectivo')
  const [cashCurrency, setCashCurrency] = useState<PaymentCurrency>('MXN')
  const [cashCurrencies, setCashCurrencies] = useState<PaymentCurrency[]>(['MXN'])
  const [exchangeRate, setExchangeRate] = useState<number | null>(null)
  const [recibido, setRecibido] = useState('')
  const [recibidoUsd, setRecibidoUsd] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [payments, setPayments] = useState<Pago[]>([])
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [checkoutAccount, setCheckoutAccount] = useState<OpenAccount | null>(null)
  const [openAccounts, setOpenAccounts] = useState<OpenAccount[]>([])
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null)
  const [accountDialogOpen, setAccountDialogOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [accountSaving, setAccountSaving] = useState(false)
  const [corteOpen, setCorteOpen] = useState(false)
  const [corteConfirmado, setCorteConfirmado] = useState(false)
  const [corteSaving, setCorteSaving] = useState(false)
  const [cashCount, setCashCount] = useState('')
  const [cutResult, setCutResult] = useState<CutResponse | null>(null)
  const [cutPrintDate, setCutPrintDate] = useState<string | null>(null)
  const [splitPeople, setSplitPeople] = useState('1')
  const [splitEnabled, setSplitEnabled] = useState(false)
  const [printConfirmOpen, setPrintConfirmOpen] = useState(false)
  const [panelTab, setPanelTab] = useState<PanelTab>('carrito')
  const [ticketToPrint, setTicketToPrint] = useState<TicketImprimible | null>(null)
  const [ticketHeader, setTicketHeader] = useState('La Cima Padel Club')
  const [ticketFooter, setTicketFooter] = useState('Gracias por tu visita')
  const [ticketRfc, setTicketRfc] = useState('')
  const [ticketAddress, setTicketAddress] = useState('')
  const [ticketPhone, setTicketPhone] = useState('')

  // Ventas acumuladas del turno actual
  const [ventasTurno, setVentasTurno] = useState<VentaTurno[]>([])
  const [turnoInicio, setTurnoInicio] = useState('--:--')
  const [cashSession, setCashSession] = useState<CashSessionResponse | null>(null)
  const [cashSessionReady, setCashSessionReady] = useState(false)
  const [currentUsername, setCurrentUsername] = useState('Usuario')
  const [draftLoaded, setDraftLoaded] = useState(false)

  const scanRef = useRef<HTMLInputElement>(null)
  const productRequestRef = useRef<AbortController | null>(null)
  const productsErrorNotifiedRef = useRef(false)

  const loadOpenAccounts = useCallback(async () => {
    const response = await fetch('/api/open-accounts', { cache: 'no-store' })
    if (!response.ok) {
      const result = await response.json() as { error?: string }
      throw new Error(result.error ?? 'No se pudieron cargar las cuentas abiertas')
    }
    const accounts = await response.json() as OpenAccount[]
    setOpenAccounts(accounts)
    setSelectedAccountId((current) => current && accounts.some((account) => account.id === current)
      ? current
      : null)
    return accounts
  }, [])

  useEffect(() => {
    try {
      const storedDraft = sessionStorage.getItem(draftStorageKey)
      if (storedDraft) {
        const parsed: unknown = JSON.parse(storedDraft)
        if (!isPosDraft(parsed)) throw new Error('Los datos de la venta pendiente no son válidos')
        setCart(parsed.cart)
        setDescuento(parsed.descuento)
        setMetodo(parsed.metodo)
        if (parsed.cashCurrency) setCashCurrency(parsed.cashCurrency)
        if (parsed.cashCurrencies) setCashCurrencies(parsed.cashCurrencies)
        setRecibido(parsed.recibido)
        setRecibidoUsd(parsed.recibidoUsd ?? '')
        setPaymentAmount(parsed.paymentAmount)
        setPayments(parsed.payments)
        setSplitPeople(parsed.splitPeople)
        setSplitEnabled(parsed.splitEnabled)
      }
    } catch (error) {
      try {
        sessionStorage.removeItem(draftStorageKey)
      } catch (removeError) {
        console.error('No se pudo limpiar el borrador de venta inválido', removeError)
      }
      toast.error('No se pudo restaurar la venta pendiente; inicia una nueva venta')
      console.error('No se pudo restaurar la venta pendiente', error)
    } finally {
      setDraftLoaded(true)
    }
  }, [draftStorageKey])

  useEffect(() => {
    if (!draftLoaded) return
    const draft: PosDraft = {
      cart,
      descuento,
      metodo,
      cashCurrency,
      cashCurrencies,
      recibido,
      recibidoUsd,
      paymentAmount,
      payments,
      splitPeople,
      splitEnabled,
    }
    try {
      sessionStorage.setItem(draftStorageKey, JSON.stringify(draft))
    } catch (error) {
      console.error('No se pudo guardar la venta pendiente', error)
      toast.error('No se pudo guardar la venta pendiente en esta sesión del navegador')
    }
  }, [cart, cashCurrency, cashCurrencies, descuento, draftLoaded, draftStorageKey, metodo, paymentAmount, payments, recibido, recibidoUsd, splitEnabled, splitPeople])

  const openCashSession = useCallback(async () => {
    const response = await fetch('/api/cash-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'open' }),
    })
    if (!response.ok) {
      const result = await response.json() as { error?: string }
      throw new Error(result.error ?? 'No se pudo abrir el turno de caja')
    }
    const session = await response.json() as CashSessionResponse
    setCashSession(session)
    setTurnoInicio(new Date(session.openedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }))
    setVentasTurno(session.sales.map((sale) => {
      const payments: Pago[] = sale.payments.map((payment, index) => ({
        id: `${sale.id}-${index}`,
        metodo: payment.method === 'cash' ? 'Efectivo' : payment.method === 'card' ? 'Tarjeta' : 'Transferencia',
        monto: payment.amount,
        tenderCurrency: payment.tenderCurrency,
        tenderAmount: payment.tenderAmount,
      }))
      return {
        id: sale.id,
        folio: sale.folio,
        hora: new Date(sale.soldAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        fecha: sale.soldAt,
        total: sale.total,
        metodo: payments.length === 1 ? payments[0].metodo : 'Mixto',
        items: sale.items,
        pagadores: 1,
        pagos: payments,
      }
    }))
    setCashCount((session.openingAmount + session.totals.cash).toFixed(2))
    setCashSessionReady(true)
    try {
      await loadOpenAccounts()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudieron cargar las cuentas abiertas')
    }
    return session
  }, [loadOpenAccounts])

  const refreshProducts = useCallback(async () => {
    productRequestRef.current?.abort()
    const controller = new AbortController()
    productRequestRef.current = controller

    try {
      const response = await fetch('/api/products', {
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error ?? 'No se pudo cargar el inventario')
      }
      const latestProducts = await response.json() as Product[]
      setProducts(latestProducts)
      setProductsError(null)
      productsErrorNotifiedRef.current = false
    } catch (error) {
      if (controller.signal.aborted) return
      const message = error instanceof Error ? error.message : 'No se pudo cargar el inventario'
      setProductsError(message)
      if (!productsErrorNotifiedRef.current) toast.error(message)
      productsErrorNotifiedRef.current = true
    } finally {
      if (productRequestRef.current === controller) {
        productRequestRef.current = null
        setProductsLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const storedSequence = Number.parseInt(localStorage.getItem(FOLIO_SEQUENCE_KEY) ?? '', 10)
    if (!Number.isFinite(storedSequence)) {
      localStorage.setItem(FOLIO_SEQUENCE_KEY, '0')
    }

    const storedSettings = localStorage.getItem(SETTINGS_KEY)
    if (storedSettings) {
      try {
        const settings = JSON.parse(storedSettings) as {
          ticketHeader?: unknown
          ticketFooter?: unknown
          rfc?: unknown
          address?: unknown
          phone?: unknown
        }
        if (typeof settings.ticketHeader === 'string') setTicketHeader(settings.ticketHeader)
        if (typeof settings.ticketFooter === 'string') setTicketFooter(settings.ticketFooter)
        if (typeof settings.rfc === 'string') setTicketRfc(settings.rfc)
        if (typeof settings.address === 'string') setTicketAddress(settings.address)
        if (typeof settings.phone === 'string') setTicketPhone(settings.phone)
      } catch {
        toast.error('No se pudo cargar la configuración del comprobante')
      }
    }
  }, [])

  useEffect(() => {
    let active = true
    fetch('/api/exchange-rate', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json() as { rate?: unknown; error?: string }
        if (!response.ok) throw new Error(result.error ?? 'No se pudo consultar el tipo de cambio')
        let rate: number | null = null
        if (result.rate !== null) {
          if (typeof result.rate !== 'number' || !Number.isFinite(result.rate) || result.rate <= 0) {
            throw new Error('El tipo de cambio recibido no es válido')
          }
          rate = result.rate
        }
        if (active) setExchangeRate(rate)
      })
      .catch((error: unknown) => {
        console.error('No se pudo cargar el tipo de cambio para Venta', error)
        if (active) toast.error(error instanceof Error ? error.message : 'No se pudo consultar el tipo de cambio')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshProducts()
    }

    void refreshProducts()
    const interval = window.setInterval(() => void refreshProducts(), 30_000)
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      const request = productRequestRef.current
      productRequestRef.current = null
      request?.abort()
    }
  }, [refreshProducts])

  useEffect(() => {
    void openCashSession().catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : 'No se pudo abrir el turno de caja')
    })
  }, [openCashSession])

  useEffect(() => {
    let active = true
    fetch('/api/auth/session', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('No se pudo consultar el usuario actual')
        const user = await response.json() as { username?: string }
        if (active && user.username) setCurrentUsername(user.username)
      })
      .catch((error: unknown) => {
        console.error('No se pudo consultar el usuario actual', error)
      })
    return () => { active = false }
  }, [])

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const matchAllowedCategory = !allowedCategories
        || allowedCategories.some((allowedCategory) => allowedCategory === p.categoria)
      const matchSelectedCategory = categoria === 'Todos' || p.categoria === categoria
      const matchQuery =
        p.nombre.toLowerCase().includes(query.toLowerCase()) ||
        p.codigo.includes(query)
      return p.activo && matchAllowedCategory && matchSelectedCategory && matchQuery
    })
  }, [allowedCategories, query, categoria, products])

  function addProduct(p: Product) {
    const currentQuantity = cart.find((item) => item.key === p.id)?.cantidad ?? 0
    if (p.tipo === 'Inventario' && currentQuantity >= p.existencias) {
      toast.error(isOutOfStock(p)
        ? 'Este producto no tiene existencias disponibles'
        : 'No hay más existencias disponibles para agregar')
      return false
    }
    const isCourtRental = p.codigo === '7501011'
    const isWeekend = [0, 6].includes(new Date().getDay())
    setCart((prev) => {
      const found = prev.find((i) => i.key === p.id)
      if (found) {
        return prev.map((i) =>
          i.key === p.id ? { ...i, cantidad: i.cantidad + 1, addedAt: Date.now() } : i,
        )
      }
      return [...prev, { key: p.id, nombre: p.nombre, precio: p.precio, cantidad: 1, courtRental: isCourtRental && isWeekend, addedAt: Date.now() }]
    })
    // Switch to carrito tab when adding a product
    setPanelTab('carrito')
    return true
  }

  async function addProductToAccount(product: Product) {
    if (!selectedAccountId) {
      toast.error('Selecciona una cuenta abierta antes de agregar productos')
      setPanelTab('cuentas')
      return
    }
    setAccountSaving(true)
    try {
      const response = await fetch('/api/open-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add-item',
          accountId: selectedAccountId,
          productId: product.id,
        }),
      })
      if (!response.ok) {
        const result = await response.json() as { error?: string }
        throw new Error(result.error ?? 'No se pudo agregar el artículo a la cuenta')
      }
      const updated = await response.json() as OpenAccount
      setOpenAccounts((current) => current.map((account) => account.id === updated.id ? updated : account))
      toast.success(`${product.nombre} agregado a ${updated.customerName}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo agregar el artículo a la cuenta')
    } finally {
      setAccountSaving(false)
    }
  }

  async function selectProduct(product: Product) {
    if (panelTab === 'cuentas' && selectedAccountId) {
      await addProductToAccount(product)
      return
    }
    addProduct(product)
  }

  async function handleScan(e: React.FormEvent) {
    e.preventDefault()
    const code = query.trim()
    if (!code) return
    const match = products.find((p) => p.codigo === code)
    if (match) {
      if (panelTab === 'cuentas' && selectedAccountId) {
        await addProductToAccount(match)
      } else if (addProduct(match)) {
        toast.success(`Agregado: ${match.nombre}`)
      }
      setQuery('')
    } else if (filtered.length === 1) {
      await selectProduct(filtered[0])
      setQuery('')
    } else {
      toast.error('Código no encontrado')
    }
  }

  async function createOpenAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = customerName.trim()
    if (!name) {
      toast.error('Ingresa el nombre del cliente')
      return
    }
    setAccountSaving(true)
    try {
      const response = await fetch('/api/open-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', customerName: name }),
      })
      if (!response.ok) {
        const result = await response.json() as { error?: string }
        throw new Error(result.error ?? 'No se pudo abrir la cuenta')
      }
      const account = await response.json() as OpenAccount
      setOpenAccounts((current) => [...current, account])
      setSelectedAccountId(account.id)
      setPanelTab('cuentas')
      setCustomerName('')
      setAccountDialogOpen(false)
      toast.success(`Cuenta abierta para ${account.customerName}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo abrir la cuenta')
    } finally {
      setAccountSaving(false)
    }
  }

  async function cancelOpenAccount(account: OpenAccount) {
    if (!window.confirm(`¿Cancelar la cuenta de ${account.customerName}?`)) return
    setAccountSaving(true)
    try {
      const response = await fetch('/api/open-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', accountId: account.id }),
      })
      if (!response.ok) {
        const result = await response.json() as { error?: string }
        throw new Error(result.error ?? 'No se pudo cancelar la cuenta')
      }
      setOpenAccounts((await response.json()) as OpenAccount[])
      setSelectedAccountId(null)
      toast.success(`Cuenta de ${account.customerName} cancelada`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cancelar la cuenta')
    } finally {
      setAccountSaving(false)
    }
  }

  function changeQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => (i.key === key ? { ...i, cantidad: i.cantidad + delta } : i))
        .filter((i) => i.cantidad > 0),
    )
  }

  function removeItem(key: string) {
    setCart((prev) => prev.filter((i) => i.key !== key))
  }

  const lineTotal = (item: CartItem) => item.courtRental
    ? Math.ceil(item.cantidad / 2) * item.precio
    : item.precio * item.cantidad
  const subtotal = cart.reduce((a, i) => a + lineTotal(i), 0)
  const descuentoMonto = Math.min(subtotal, (subtotal * descuento) / 100)
  const total = subtotal - descuentoMonto
  const checkoutSubtotal = checkoutAccount
    ? checkoutAccount.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
    : subtotal
  const checkoutDiscount = checkoutAccount
    ? checkoutAccount.items.reduce((sum, item) => sum + item.discountAmount, 0)
    : descuentoMonto
  const checkoutTotal = checkoutAccount?.total ?? total
  const paidAmount = payments.reduce((sum, payment) => sum + payment.monto, 0)
  const remainingAmount = Math.max(0, checkoutTotal - paidAmount)
  const suggestedPayment = remainingAmount / Math.max(1, Number(splitPeople) - payments.length)
  const paymentInputValue = Number.parseFloat(paymentAmount) || 0
  const usdCashPayment = checkoutAccount !== null && metodo === 'Efectivo' && cashCurrency === 'USD'
  const cashReceivedMxnCents = cashCurrencies.includes('MXN')
    ? Math.max(0, Math.round((Number.parseFloat(recibido) || 0) * 100))
    : 0
  const cashReceivedUsdMxnCents = cashCurrencies.includes('USD') && exchangeRate !== null
    ? Math.max(0, Math.round((Number.parseFloat(recibidoUsd) || 0) * exchangeRate * 100))
    : 0
  const cashReceivedValue = (cashReceivedMxnCents + cashReceivedUsdMxnCents) / 100
  const paymentValue = usdCashPayment && exchangeRate !== null
    ? Math.round(paymentInputValue * exchangeRate * 100) / 100
    : metodo === 'Efectivo' && checkoutAccount === null
      ? Math.min(cashReceivedValue, remainingAmount)
      : paymentInputValue
  const cambio = checkoutAccount === null
    ? Math.max(0, cashReceivedValue - remainingAmount)
    : 0

  function formatPaymentAmount(amountInMxn: number) {
    return usdCashPayment && exchangeRate !== null
      ? (amountInMxn / exchangeRate).toFixed(4)
      : amountInMxn.toFixed(2)
  }

  function selectPaymentMethod(nextMethod: MetodoPago) {
    const amountInMxn = metodo === 'Efectivo' && checkoutAccount === null
      ? paymentValue || remainingAmount
      : paymentValue
    const nextAmount = nextMethod === 'Efectivo' && checkoutAccount !== null && cashCurrency === 'USD' && exchangeRate !== null
      ? amountInMxn / exchangeRate
      : amountInMxn
    setMetodo(nextMethod)
    setPaymentAmount(nextAmount.toFixed(nextMethod === 'Efectivo' && checkoutAccount !== null && cashCurrency === 'USD' ? 4 : 2))
    setRecibido('')
    setRecibidoUsd('')
  }

  function selectCashCurrency(nextCurrency: PaymentCurrency) {
    if (nextCurrency === 'USD' && exchangeRate === null) return
    if (metodo === 'Efectivo' && exchangeRate !== null) {
      const amountInMxn = cashCurrency === 'USD'
        ? paymentInputValue * exchangeRate
        : paymentInputValue
      const nextAmount = nextCurrency === 'USD' ? amountInMxn / exchangeRate : amountInMxn
      setPaymentAmount(nextAmount.toFixed(nextCurrency === 'USD' ? 4 : 2))
    }
    setCashCurrency(nextCurrency)
    setRecibido('')
    setRecibidoUsd('')
  }

  function toggleCashCurrency(currencyCode: PaymentCurrency) {
    if (currencyCode === 'USD' && exchangeRate === null) return
    if (cashCurrencies.includes(currencyCode)) {
      if (cashCurrencies.length === 1) return
      setCashCurrencies(cashCurrencies.filter((selected) => selected !== currencyCode))
      if (currencyCode === 'MXN') setRecibido('')
      else setRecibidoUsd('')
      return
    }
    setCashCurrencies([...cashCurrencies, currencyCode])
  }

  function cancelSale() {
    if (cart.length === 0) return
    setCart([])
    setDescuento(0)
    setRecibido('')
    setRecibidoUsd('')
    setSplitPeople('1')
    setPaymentAmount('')
    setPayments([])
    toast('Venta cancelada')
  }

  async function chargeOpenAccount(accountPayments: Pago[]) {
    if (!checkoutAccount) return
    const paidCents = accountPayments.reduce((sum, payment) => sum + Math.round(payment.monto * 100), 0)
    if (paidCents !== Math.round(checkoutAccount.total * 100)) {
      toast.error('Para cerrar la cuenta, el pago debe cubrir el total completo')
      return
    }
    const sequence = (Number.parseInt(localStorage.getItem(FOLIO_SEQUENCE_KEY) ?? '0', 10) || 0) + 1
    const folio = `V-${String(sequence).padStart(6, '0')}`
    const response = await fetch('/api/open-accounts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'charge',
        accountId: checkoutAccount.id,
        folio,
        payersCount: splitEnabled ? Math.max(2, Number(splitPeople) || 2) : accountPayments.length,
      }),
    })
    if (!response.ok) {
      const result = await response.json() as { error?: string }
      throw new Error(result.error ?? 'No se pudo cobrar la cuenta abierta')
    }
    const sale = await response.json() as {
      id: string
      folio: string
      subtotal: number
      discountAmount: number
      total: number
      items: { description: string; quantity: number; unitPrice: number; lineTotal: number }[]
    }
    localStorage.setItem(FOLIO_SEQUENCE_KEY, String(sequence))
    const now = new Date()
    const hora = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
    const fecha = now.toISOString()
    const itemsCount = sale.items.reduce((sum, item) => sum + item.quantity, 0)
    const completedSale: VentaTurno = {
      id: sale.id,
      folio: sale.folio,
      hora,
      fecha,
      total: sale.total,
      metodo: accountPayments.length > 1 ? 'Mixto' : accountPayments[0].metodo,
      items: itemsCount,
      pagadores: splitEnabled ? Math.max(2, Number(splitPeople) || 2) : accountPayments.length,
      pagos: accountPayments,
    }
    const ticket: TicketImprimible = {
      folio: sale.folio,
      fecha: now.toLocaleDateString('es-MX'),
      hora,
      subtotal: sale.subtotal,
      descuento: sale.discountAmount,
      total: sale.total,
      pagadores: splitEnabled ? Math.max(2, Number(splitPeople) || 2) : accountPayments.length,
      items: sale.items.map((item) => ({
        nombre: item.description,
        cantidad: item.quantity,
        precio: item.unitPrice,
        importe: item.lineTotal,
      })),
      pagos: accountPayments,
    }

    setVentasTurno((current) => [completedSale, ...current])
    setOpenAccounts((current) => current.filter((account) => account.id !== checkoutAccount.id))
    setSelectedAccountId(null)
    setTicketToPrint(ticket)
    const storedSales = JSON.parse(localStorage.getItem(SALES_STORAGE_KEY) ?? '[]') as VentaTurno[]
    localStorage.setItem(SALES_STORAGE_KEY, JSON.stringify([completedSale, ...storedSales]))
    setCheckoutOpen(false)
    setCheckoutAccount(null)
    setPrintConfirmOpen(true)
    setPayments([])
    setRecibido('')
    setRecibidoUsd('')
    setPaymentAmount('')
    toast.success(`Cuenta de ${checkoutAccount.customerName} cobrada`, {
      description: `${itemsCount} artículos · ${currency(sale.total)}`,
    })
    void refreshProducts()
  }

  async function confirmSale() {
    if (checkoutAccount && Math.round(remainingAmount * 100) === 0) {
      setAccountSaving(true)
      try {
        await chargeOpenAccount(payments)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'No se pudo cobrar la cuenta abierta')
      } finally {
        setAccountSaving(false)
      }
      return
    }

    if (
      metodo === 'Efectivo'
      && exchangeRate === null
      && (usdCashPayment || (checkoutAccount === null
        && cashCurrencies.includes('USD')
        && (Number.parseFloat(recibidoUsd) || 0) > 0))
    ) {
      toast.error('No hay un tipo de cambio configurado para cobrar en dólares')
      return
    }
    const amount = Math.round(paymentValue * 100) / 100
    if (amount <= 0 || Math.round(amount * 100) > Math.round(remainingAmount * 100)) {
      toast.error('El monto debe ser mayor a cero y no superar el saldo pendiente')
      return
    }
    const newPayments: Pago[] = []
    if (checkoutAccount === null && metodo === 'Efectivo') {
      const amountCents = Math.round(amount * 100)
      const usdAmountCents = Math.min(cashReceivedUsdMxnCents, amountCents)
      const mxnAmountCents = Math.min(cashReceivedMxnCents, amountCents - usdAmountCents)
      if (usdAmountCents > 0 && exchangeRate !== null) {
        const tenderAmount = usdAmountCents === cashReceivedUsdMxnCents
          ? Number.parseFloat(recibidoUsd)
          : Number(((usdAmountCents / 100) / exchangeRate).toFixed(4))
        newPayments.push({
          id: `${Date.now()}-${payments.length}`,
          metodo,
          monto: usdAmountCents / 100,
          tenderCurrency: 'USD',
          tenderAmount,
        })
      }
      if (mxnAmountCents > 0) {
        newPayments.push({
          id: `${Date.now()}-${payments.length + newPayments.length}`,
          metodo,
          monto: mxnAmountCents / 100,
          tenderCurrency: 'MXN',
          tenderAmount: mxnAmountCents / 100,
        })
      }
      const registeredAmountCents = newPayments.reduce((sum, item) => sum + Math.round(item.monto * 100), 0)
      if (registeredAmountCents !== amountCents) {
        toast.error('El efectivo recibido no cubre el monto a registrar')
        return
      }
    } else {
      newPayments.push({
        id: `${Date.now()}-${payments.length}`,
        metodo,
        monto: amount,
        tenderCurrency: metodo === 'Efectivo' ? cashCurrency : 'MXN',
        tenderAmount: metodo === 'Efectivo' ? paymentInputValue : amount,
      })
    }
    const updatedPayments = [...payments, ...newPayments]
    const updatedPaidAmount = updatedPayments.reduce((sum, item) => sum + item.monto, 0)
    const updatedRemaining = Math.max(0, checkoutTotal - updatedPaidAmount)

    if (checkoutAccount) {
      setAccountSaving(true)
      try {
        const response = await fetch('/api/open-accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'payment',
            accountId: checkoutAccount.id,
            method: metodo === 'Efectivo' ? 'cash' : metodo === 'Tarjeta' ? 'card' : 'transfer',
            amount,
            tenderCurrency: metodo === 'Efectivo' ? cashCurrency : 'MXN',
            tenderAmount: metodo === 'Efectivo' ? paymentInputValue : amount,
          }),
        })
        if (!response.ok) {
          const result = await response.json() as { error?: string }
          throw new Error(result.error ?? 'No se pudo registrar el abono')
        }
        const updatedAccount = await response.json() as OpenAccount
        const accountPayments = updatedAccount.payments.map(toPago)
        const accountPaidCents = accountPayments.reduce((sum, item) => sum + Math.round(item.monto * 100), 0)
        const accountRemainingCents = Math.max(0, Math.round(updatedAccount.total * 100) - accountPaidCents)
        const accountRemaining = accountRemainingCents / 100
        setOpenAccounts((current) => current.map((account) => account.id === updatedAccount.id ? updatedAccount : account))
        setCheckoutAccount(updatedAccount)
        setPayments(accountPayments)
        setPaymentAmount(accountRemaining > 0 ? formatPaymentAmount(accountRemaining) : '')
        setRecibido('')
        setRecibidoUsd('')
        if (accountRemaining > 0.01) {
          toast.success('Abono registrado', { description: `Saldo pendiente: ${currency(accountRemaining)}` })
          return
        }
        await chargeOpenAccount(accountPayments)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'No se pudo registrar el abono')
      } finally {
        setAccountSaving(false)
      }
      return
    }

    setPayments(updatedPayments)
    if (updatedRemaining > 0.01) {
      setPaymentAmount(formatPaymentAmount(updatedRemaining))
      setRecibido('')
      setRecibidoUsd('')
      toast.success('Pago registrado', { description: `Saldo pendiente: ${currency(updatedRemaining)}` })
      return
    }

    const sequence = (Number.parseInt(localStorage.getItem(FOLIO_SEQUENCE_KEY) ?? '0', 10) || 0) + 1
    const folio = `V-${String(sequence).padStart(6, '0')}`
    localStorage.setItem(FOLIO_SEQUENCE_KEY, String(sequence))
    const now = new Date()
    const hora = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
    const fecha = now.toISOString()
    const itemsCount = cart.reduce((a, i) => a + i.cantidad, 0)
    const venta: VentaTurno = {
      id: `${sequence}-${now.getTime()}`,
      folio,
      hora,
      fecha,
      total,
      metodo: updatedPayments.length === 1 ? updatedPayments[0].metodo : 'Mixto',
      items: itemsCount,
      pagadores: splitEnabled ? Math.max(2, Number(splitPeople) || 2) : 1,
      pagos: updatedPayments,
    }
    const ticket: TicketImprimible = {
      folio,
      fecha: now.toLocaleDateString('es-MX'),
      hora,
      subtotal,
      descuento: descuentoMonto,
      total,
      pagadores: venta.pagadores,
      items: cart.map((item) => ({
        nombre: item.nombre,
        cantidad: item.cantidad,
        precio: item.precio,
        importe: lineTotal(item),
      })),
      pagos: updatedPayments,
    }

    const response = await fetch('/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folio,
        subtotal,
        discountAmount: descuentoMonto,
        total,
        payersCount: venta.pagadores,
        items: cart.map((item) => {
          const product = products.find((candidate) => candidate.id === item.key)
          const itemLineTotal = lineTotal(item)
          return {
            sku: product?.codigo ?? null,
            description: item.nombre,
            quantity: item.cantidad,
            unitPrice: item.precio,
            discountAmount: item.precio * item.cantidad - itemLineTotal,
            lineTotal: itemLineTotal,
          }
        }),
        payments: updatedPayments.map((item) => ({
          method: item.metodo === 'Efectivo' ? 'cash' : item.metodo === 'Tarjeta' ? 'card' : 'transfer',
          amount: item.monto,
          tenderCurrency: item.tenderCurrency ?? 'MXN',
          tenderAmount: item.tenderAmount ?? item.monto,
        })),
      }),
    })
    if (!response.ok) {
      const responseText = await response.text()
      let errorMessage = 'No se pudo registrar la venta'
      try {
        const responseBody = JSON.parse(responseText) as { error?: string }
        errorMessage = responseBody.error ?? errorMessage
      } catch {
        // Mantiene un mensaje útil aunque el servidor responda con texto no JSON.
      }
      toast.error(errorMessage)
      return
    }

    void refreshProducts()
    setVentasTurno((prev) => [venta, ...prev])
    setTicketToPrint(ticket)
    const sales = JSON.parse(localStorage.getItem(SALES_STORAGE_KEY) ?? '[]') as VentaTurno[]
    localStorage.setItem(SALES_STORAGE_KEY, JSON.stringify([venta, ...sales]))

    setCheckoutOpen(false)
    setPrintConfirmOpen(true)
    toast.success('Venta registrada', {
      description: `${itemsCount} artículos · ${currency(total)}`,
    })
    setCart([])
    setDescuento(0)
    setRecibido('')
    setRecibidoUsd('')
    setPaymentAmount('')
    setCashCurrency('MXN')
    setCashCurrencies(['MXN'])
    setSplitPeople('1')
    setPayments([])
    setSplitEnabled(false)
  }

  function sendToPrint() {
    if (!ticketToPrint) {
      toast.error('No hay un comprobante disponible para imprimir')
      return
    }
    setPrintConfirmOpen(false)
    window.print()
    toast.success('Se abrió el diálogo de impresión')
  }

  function imprimirCorte() {
    const resetPrintMode = () => {
      document.body.removeAttribute('data-printing-cash-cut')
    }
    window.addEventListener('afterprint', resetPrintMode, { once: true })
    setCutPrintDate(new Date().toISOString())
    document.body.setAttribute('data-printing-cash-cut', 'true')
    window.requestAnimationFrame(() => window.print())
    toast.success('Se abrió el diálogo de impresión')
  }

  function openCheckout() {
    setCheckoutAccount(null)
    setPayments([])
    setMetodo('Efectivo')
    setCashCurrency('MXN')
    setCashCurrencies(['MXN'])
    setRecibido('')
    setRecibidoUsd('')
    setPaymentAmount(suggestedPayment.toFixed(2))
    setCheckoutOpen(true)
  }

  function openAccountCheckout(account: OpenAccount) {
    if (account.items.length === 0) {
      toast.error('Agrega artículos antes de cobrar esta cuenta')
      return
    }
    setCheckoutAccount(account)
    setPayments(account.payments.map(toPago))
    setMetodo('Efectivo')
    setCashCurrency('MXN')
    setRecibido('')
    setRecibidoUsd('')
    const paid = account.payments.reduce((sum, payment) => sum + payment.amount, 0)
    setPaymentAmount(Math.max(0, account.total - paid).toFixed(2))
    setCheckoutOpen(true)
  }

  function abrirCorte() {
    setCutResult(null)
    setCashCount(((cashSession?.openingAmount ?? 0) + porMetodo.Efectivo).toFixed(2))
    setCorteConfirmado(false)
    setCorteOpen(true)
  }

  async function hacerCorte() {
    const closingCash = Number(cashCount)
    if (!cashCount.trim() || !Number.isFinite(closingCash) || closingCash < 0) {
      toast.error('Ingresa una cantidad válida de efectivo contado')
      return
    }
    setCorteSaving(true)
    try {
      const response = await fetch('/api/cash-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close', closingCash }),
      })
      if (!response.ok) {
        const result = await response.json() as { error?: string }
        throw new Error(result.error ?? 'No se pudo realizar el corte')
      }
      const result = await response.json() as CutResponse
      setCutResult(result)
      setCashSessionReady(false)
      setCorteConfirmado(true)
      toast.success('Corte de caja guardado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo realizar el corte')
    } finally {
      setCorteSaving(false)
    }
  }

  // Totales del turno por método de pago
  const openAccountPayments = openAccounts.flatMap((account) => account.payments)
  const totalTurno = ventasTurno.reduce((a, v) => a + v.total, 0)
    + openAccountPayments.reduce((sum, payment) => sum + payment.amount, 0)
  const porMetodo = ventasTurno.reduce(
    (acc, venta) => {
      for (const pago of venta.pagos) {
        acc[pago.metodo] += pago.monto
      }
      return acc
    },
    { Efectivo: 0, Tarjeta: 0, Transferencia: 0 },
  )
  for (const payment of openAccountPayments) {
    const method = payment.method === 'cash' ? 'Efectivo' : payment.method === 'card' ? 'Tarjeta' : 'Transferencia'
    porMetodo[method] += payment.amount
  }
  const efectivoUsd = ventasTurno.reduce((sum, venta) => (
    sum + venta.pagos.reduce((paymentSum, payment) => (
      paymentSum + (payment.metodo === 'Efectivo' && payment.tenderCurrency === 'USD'
        ? payment.tenderAmount ?? 0
        : 0)
    ), 0)
  ), 0) + openAccountPayments.reduce((sum, payment) => (
    sum + (payment.method === 'cash' && payment.tenderCurrency === 'USD' ? payment.tenderAmount : 0)
  ), 0)

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 lg:grid-cols-[1fr_380px]">
      {/* Catálogo */}
      <div className="space-y-4">
        {/* Barra: búsqueda + botón corte de caja */}
        <div className="flex gap-2">
          <form onSubmit={handleScan} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <ScanLine className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                ref={scanRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Escanea código o busca producto…"
                className="h-12 pl-10 text-base"
                aria-label="Buscar o escanear producto"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Limpiar"
                  onClick={() => setQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <Button type="submit" size="lg" className="h-12 gap-2">
              <Search className="size-4" />
              Agregar
            </Button>
          </form>
          <Button
            variant="outline"
            size="lg"
            className="h-12 gap-2 border-border text-muted-foreground hover:text-foreground"
            onClick={abrirCorte}
          >
            <ClipboardList className="size-4.5" />
            <span className="hidden sm:inline">Corte de caja</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {visibleCategories.map((c) => (
            <button
              key={c}
              onClick={() => setCategoria(c)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                categoria === c
                  ? 'border-transparent bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {filtered.map((p) => {
            const bajo = p.inventarioMinimo > 0 && p.existencias <= p.inventarioMinimo
            const sinExistencias = isOutOfStock(p)
            return (
              <button
                key={p.id}
                onClick={() => void selectProduct(p)}
                disabled={sinExistencias || accountSaving}
                title={sinExistencias ? 'Sin existencias disponibles' : undefined}
                className={cn(
                  'group flex flex-col rounded-xl border border-border bg-card p-4 text-left transition-all',
                  sinExistencias
                    ? 'cursor-not-allowed grayscale opacity-50'
                    : 'hover:border-primary/60 hover:shadow-sm active:scale-[0.98]',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{p.categoria}</span>
                  {bajo && (
                    <span className="size-2 rounded-full bg-destructive" title="Inventario bajo" />
                  )}
                </div>
                <p className="mt-2 line-clamp-2 text-sm font-medium leading-snug">
                  {p.nombre}
                </p>
                <p className="mt-auto pt-3 text-lg font-semibold text-primary">
                  {currency(p.precio)}
                </p>
                {sinExistencias && (
                  <span className="mt-1 text-xs font-medium text-muted-foreground">Sin existencias</span>
                )}
              </button>
            )
          })}
          {filtered.length === 0 && (
            <div className="col-span-full rounded-xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
              {productsLoading
                ? 'Cargando inventario…'
                : productsError
                  ? 'No se pudo cargar el inventario.'
                  : 'No se encontraron productos.'}
            </div>
          )}
        </div>
        {productsError && (
          <div role="alert" className="flex items-center justify-between gap-3 text-sm text-destructive">
            <span>{productsError}</span>
            <Button variant="outline" size="sm" onClick={() => void refreshProducts()}>
              Reintentar
            </Button>
          </div>
        )}
      </div>

      {/* Panel derecho: Carrito / Tickets */}
      <Card className="flex h-[calc(100vh-10rem)] flex-col overflow-hidden p-0 lg:sticky lg:top-20">
        {/* Tab bar */}
        <div className="flex border-b border-border">
          <button
            onClick={() => setPanelTab('carrito')}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 py-3 text-sm font-medium transition-colors',
              panelTab === 'carrito'
                ? 'border-b-2 border-primary text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <ShoppingCart className="size-4" />
            Venta actual
            {cart.length > 0 && (
              <Badge className="h-5 min-w-5 justify-center rounded-full px-1.5 text-[10px]">
                {cart.reduce((a, i) => a + i.cantidad, 0)}
              </Badge>
            )}
          </button>
          <button
            onClick={() => setPanelTab('cuentas')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1 py-3 text-sm font-medium transition-colors',
              panelTab === 'cuentas'
                ? 'border-b-2 border-primary text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <UserRound className="size-4" />
            Cuentas
            {openAccounts.length > 0 && (
              <Badge variant="secondary" className="h-5 min-w-5 justify-center rounded-full px-1.5 text-[10px]">
                {openAccounts.length}
              </Badge>
            )}
          </button>
          <button
            onClick={() => setPanelTab('tickets')}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 py-3 text-sm font-medium transition-colors',
              panelTab === 'tickets'
                ? 'border-b-2 border-primary text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Receipt className="size-4" />
            Tickets
            {ventasTurno.length > 0 && (
              <Badge variant="secondary" className="h-5 min-w-5 justify-center rounded-full px-1.5 text-[10px]">
                {ventasTurno.length}
              </Badge>
            )}
          </button>
        </div>

        {/* ---- CARRITO ---- */}
        {panelTab === 'carrito' && (
          <>
            <div className="flex items-center justify-between px-4 py-2.5">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs text-muted-foreground">En turno: {currentUsername}</span>
                <span className="text-xs text-muted-foreground">
                  Tipo de cambio: {exchangeRate === null ? 'No configurado' : `1 USD = ${currency(exchangeRate)} MXN`}
                </span>
              </div>
              {cart.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground hover:text-destructive"
                  onClick={cancelSale}
                >
                  Cancelar venta
                </Button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-3">
              {cart.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground">
                  <ShoppingCart className="mb-3 size-10 opacity-30" />
                  Agrega productos para iniciar la venta.
                </div>
              ) : (
                <ul className="space-y-2">
                  {cart.map((i) => (
                    <li
                      key={i.key}
                      className="pos-cart-item flex items-center gap-2 rounded-lg border border-border bg-background p-2"
                      style={{ animationDuration: '220ms' }}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {i.nombre}
                        </p>
                        <p className="text-xs text-muted-foreground">{currency(i.precio)} c/u</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="icon"
                          className="size-7"
                          aria-label="Menos"
                          onClick={() => changeQty(i.key, -1)}
                        >
                          <Minus className="size-3.5" />
                        </Button>
                        <span className="w-6 text-center text-sm font-medium">{i.cantidad}</span>
                        <Button
                          variant="outline"
                          size="icon"
                          className="size-7"
                          aria-label="Más"
                          onClick={() => changeQty(i.key, 1)}
                        >
                          <Plus className="size-3.5" />
                        </Button>
                      </div>
                      <p className="w-20 text-right text-sm font-semibold">
                        {currency(lineTotal(i))}
                      </p>
                      <button
                        aria-label="Eliminar"
                        onClick={() => removeItem(i.key)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-border p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <Label htmlFor="descuento" className="text-sm text-muted-foreground">
                  Descuento (%)
                </Label>
                <Input
                  id="descuento"
                  type="number"
                  min={0}
                  max={100}
                  value={descuento || ''}
                  onChange={(e) =>
                    setDescuento(Math.min(100, Math.max(0, Number(e.target.value))))
                  }
                  placeholder="0"
                  className="h-9 w-24 text-right"
                />
              </div>

              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span>{currency(subtotal)}</span>
                </div>
                {descuentoMonto > 0 && (
                  <div className="flex justify-between text-accent">
                    <span>Descuento</span>
                    <span>-{currency(descuentoMonto)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 text-lg font-semibold">
                  <span>Total</span>
                  <span>{currency(total)}</span>
                </div>
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>Total en dólares (USD)</span>
                  <span>{exchangeRate === null ? 'No disponible' : usdCurrency(total / exchangeRate)}</span>
                </div>
              </div>

              <Button
                size="lg"
                className="mt-3 h-12 w-full gap-2 text-base"
                disabled={cart.length === 0}
                onClick={openCheckout}
              >
                <Banknote className="size-5" />
                Cobrar {currency(total)}
              </Button>
            </div>
          </>
        )}

        {/* ---- CUENTAS ABIERTAS ---- */}
        {panelTab === 'cuentas' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <p className="text-sm font-semibold">Cuentas abiertas</p>
                <p className="text-xs text-muted-foreground">Selecciona una cuenta y agrega productos del catálogo.</p>
              </div>
              <Button
                size="sm"
                className="shrink-0 gap-1.5"
                onClick={() => setAccountDialogOpen(true)}
                disabled={!cashSessionReady || accountSaving}
              >
                <Plus className="size-4" />
                Nueva
              </Button>
            </div>
            {selectedAccountId && (
              <div className="border-b border-primary/30 bg-primary/5 px-4 py-2 text-xs text-primary">
                Toca un producto del catálogo para agregarlo a{' '}
                <strong>{openAccounts.find((account) => account.id === selectedAccountId)?.customerName}</strong>.
              </div>
            )}
            <div className="flex-1 space-y-3 overflow-y-auto p-3">
              {openAccounts.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground">
                  <UserRound className="mb-3 size-10 opacity-30" />
                  Aún no hay cuentas abiertas en este turno.
                </div>
              ) : openAccounts.map((account) => {
                const selected = account.id === selectedAccountId
                const paid = account.payments.reduce((sum, payment) => sum + payment.amount, 0)
                const balance = Math.max(0, account.total - paid)
                return (
                  <div
                    key={account.id}
                    className={cn(
                      'rounded-xl border p-3 transition-colors',
                      selected ? 'border-primary bg-primary/5' : 'border-border bg-background',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedAccountId(selected ? null : account.id)}
                      className="flex w-full items-start justify-between gap-3 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{account.customerName}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {account.items.reduce((sum, item) => sum + item.quantity, 0)} artículo(s) · Abierta{' '}
                          {new Date(account.createdAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-primary">{currency(account.total)}</span>
                    </button>
                    {paid > 0 && (
                      <div className="mt-2 flex justify-between text-xs">
                        <span className="text-muted-foreground">Abonado {currency(paid)}</span>
                        <span className="font-medium">Saldo {currency(balance)}</span>
                      </div>
                    )}
                    {selected && (
                      <>
                        {account.items.length > 0 ? (
                          <ul className="mt-3 space-y-1.5 border-t border-border pt-2">
                            {account.items.map((item) => (
                              <li key={item.id} className="flex justify-between gap-2 text-xs">
                                <span className="min-w-0 truncate text-muted-foreground">
                                  {item.quantity} × {item.description}
                                </span>
                                <span className="shrink-0">{currency(item.lineTotal)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-3 border-t border-border pt-2 text-xs text-muted-foreground">
                            Esta cuenta no tiene artículos. Agrega productos desde el catálogo.
                          </p>
                        )}
                        <Button
                          className="mt-3 w-full gap-2"
                          onClick={() => openAccountCheckout(account)}
                          disabled={!cashSessionReady || account.items.length === 0 || accountSaving}
                        >
                          <Banknote className="size-4" />
                          {balance > 0 ? 'Abonar a cuenta' : 'Cerrar cuenta'} · {currency(balance)}
                        </Button>
                        <Button
                          variant="outline"
                          className="mt-2 w-full text-destructive hover:text-destructive"
                          onClick={() => void cancelOpenAccount(account)}
                          disabled={accountSaving || paid > 0}
                        >
                          Cancelar cuenta
                        </Button>
                        {paid > 0 && (
                          <p className="mt-1 text-center text-xs text-muted-foreground">
                            No se puede cancelar una cuenta con abonos registrados.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ---- TICKETS ---- */}
        {panelTab === 'tickets' && (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Header turno */}
            <div className="border-b border-border px-4 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    Turno desde las {turnoInicio}
                  </p>
                  <p className="mt-0.5 text-sm font-medium">
                    {ventasTurno.length} venta{ventasTurno.length !== 1 ? 's' : ''} &middot;{' '}
                    <span className="text-primary font-semibold">{currency(totalTurno)}</span>
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  onClick={abrirCorte}
                >
                  <ClipboardList className="size-3.5" />
                  Corte
                </Button>
              </div>

              {/* Resumen métodos */}
              <div className="mt-3 flex gap-2">
                {(['Efectivo', 'Tarjeta', 'Transferencia'] as MetodoPago[]).map((m) => (
                  <div
                    key={m}
                    className="flex-1 rounded-lg border border-border bg-muted/30 px-2 py-1.5 text-center"
                  >
                    <p className="text-[10px] text-muted-foreground">{m}</p>
                    <p className="text-xs font-semibold">{currency(porMetodo[m])}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Lista de tickets */}
            <div className="flex-1 overflow-y-auto">
              {ventasTurno.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground">
                  <Receipt className="mb-3 size-10 opacity-30" />
                  Las ventas del turno aparecerán aquí.
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {ventasTurno.map((v, idx) => (
                    <li
                      key={v.folio}
                      className={cn(
                        'tickets-slide-in flex items-center gap-3 px-4 py-3',
                        idx === 0 && 'bg-primary/5',
                      )}
                      style={{ animationDelay: `${Math.min(idx, 6) * 30}ms`, animationDuration: '250ms' }}
                    >
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                        {ventasTurno.length - idx}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-sm font-semibold text-primary">{v.folio}</p>
                        <p className="text-xs text-muted-foreground">
                          {v.hora} &middot; {v.items} art&iacute;culo{v.items !== 1 ? 's' : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold">{currency(v.total)}</p>
                        <p className="text-[10px] text-muted-foreground">{v.metodo}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Card>

      <Dialog open={accountDialogOpen} onOpenChange={setAccountDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Abrir cuenta</DialogTitle>
            <DialogDescription>Solo necesitas el nombre del cliente. Podrás agregar artículos y cobrar después.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createOpenAccount} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="open-account-customer">Nombre del cliente</Label>
              <Input
                id="open-account-customer"
                autoFocus
                maxLength={160}
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Nombre"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAccountDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={!customerName.trim() || accountSaving}>
                {accountSaving ? 'Abriendo…' : 'Abrir cuenta'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Diálogo de cobro */}
      <Dialog open={checkoutOpen} onOpenChange={setCheckoutOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Cobro</DialogTitle>
            <DialogDescription className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3">
              <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Total a cobrar</span>
              <span className="mt-1 block text-4xl font-bold tracking-tight text-primary sm:text-5xl">{currency(checkoutTotal)}</span>
              {exchangeRate !== null && (
                <span className="mt-1 block text-sm text-muted-foreground">
                  Total en dólares: {usdCurrency(checkoutTotal / exchangeRate)}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {checkoutAccount && (
              <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
                Cuenta de <strong>{checkoutAccount.customerName}</strong>
              </div>
            )}
            <div className="rounded-xl border border-border bg-muted/40 p-4">
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>Subtotal</span>
                <span>{currency(checkoutSubtotal)}</span>
              </div>
              {checkoutDiscount > 0 && (
                <div className="mt-1 flex items-center justify-between text-sm text-accent">
                  <span>Descuento</span>
                  <span>-{currency(checkoutDiscount)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Pagado</span>
                <span className="font-semibold text-accent">{currency(paidAmount)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-base">
                <span className="font-medium">Saldo pendiente</span>
                <span className="font-bold text-primary">{currency(remainingAmount)}</span>
              </div>
              {payments.length > 0 && (
                <div className="mt-3 space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
                  {payments.map((payment, index) => (
                    <div key={payment.id} className="flex justify-between">
                      <span>
                        Pago {index + 1} · {payment.metodo}
                        {payment.tenderCurrency === 'USD' ? ' (USD)' : ''}
                      </span>
                      <span>
                        {payment.tenderCurrency === 'USD' && payment.tenderAmount !== undefined
                          ? `${usdCurrency(payment.tenderAmount)} · ${currency(payment.monto)}`
                          : currency(payment.monto)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label className="mb-2 block text-sm">{checkoutAccount ? 'Abonar · método de pago' : 'Método de pago'}</Label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { m: 'Efectivo', icon: Banknote },
                    { m: 'Tarjeta', icon: CreditCard },
                    { m: 'Transferencia', icon: ArrowLeftRight },
                  ] as const
                ).map(({ m, icon: Icon }) => (
                  <button
                    key={m}
                    onClick={() => selectPaymentMethod(m)}
                    className={cn(
                      'flex flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-xs font-medium transition-colors',
                      metodo === m
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Icon className="size-5" />
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {metodo === 'Efectivo' && (
              <div className="space-y-2">
                <Label className="text-sm">Moneda del efectivo</Label>
                <div className="grid grid-cols-2 gap-2">
                  {(['MXN', 'USD'] as PaymentCurrency[]).map((currencyCode) => {
                    const selected = checkoutAccount
                      ? cashCurrency === currencyCode
                      : cashCurrencies.includes(currencyCode)
                    return (
                      <button
                        key={currencyCode}
                        type="button"
                        aria-pressed={selected}
                        disabled={currencyCode === 'USD' && exchangeRate === null}
                        onClick={() => checkoutAccount
                          ? selectCashCurrency(currencyCode)
                          : toggleCashCurrency(currencyCode)}
                        className={cn(
                          'rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                          selected
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {currencyCode === 'MXN' ? 'Pesos Mexicanos (MXN)' : 'Dólares (USD)'}
                      </button>
                    )
                  })}
                </div>
                {!checkoutAccount && (
                  <p className="text-xs text-muted-foreground">
                    Puedes seleccionar ambas monedas para combinarlas en el mismo pago.
                  </p>
                )}
              </div>
            )}

            {metodo === 'Efectivo' && !checkoutAccount && (
              <div className="space-y-2">
                <Label className="text-sm">Efectivo recibido</Label>
                {cashCurrencies.includes('MXN') && (
                  <div className="space-y-1">
                    <Label htmlFor="recibido-mxn" className="text-xs text-muted-foreground">Pesos Mexicanos (MXN)</Label>
                    <Input
                      id="recibido-mxn"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={recibido}
                      onChange={(e) => setRecibido(e.target.value)}
                      placeholder="0.00"
                      className="h-11 text-lg"
                    />
                  </div>
                )}
                {cashCurrencies.includes('USD') && (
                  <div className="space-y-1">
                    <Label htmlFor="recibido-usd" className="text-xs text-muted-foreground">Dólares (USD)</Label>
                    <Input
                      id="recibido-usd"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={recibidoUsd}
                      onChange={(e) => setRecibidoUsd(e.target.value)}
                      placeholder="0.00"
                      className="h-11 text-lg"
                    />
                  </div>
                )}
                {cashCurrencies.includes('USD') && exchangeRate !== null && (
                  <p className="text-xs text-muted-foreground">
                    {usdCurrency(Number.parseFloat(recibidoUsd) || 0)} equivale a{' '}
                    {currency(cashReceivedUsdMxnCents / 100)} MXN (1 USD = {currency(exchangeRate)} MXN)
                  </p>
                )}
                <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
                  <span className="text-muted-foreground">Total recibido equivalente</span>
                  <span className="font-semibold">{currency(cashReceivedValue)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {cashReceivedValue >= remainingAmount
                    ? 'El efectivo recibido cubre el saldo pendiente.'
                    : `Faltan ${currency(remainingAmount - cashReceivedValue)} para cubrir el saldo.`}
                </p>
                <div
                  aria-live="polite"
                  className={cn(
                    'flex items-center justify-between rounded-xl border px-4 py-3',
                    cambio > 0
                      ? 'border-accent/40 bg-accent/10'
                      : 'border-border bg-muted',
                  )}
                >
                  <span className="text-base font-semibold">Cambio (MXN)</span>
                  <span className={cn(
                    'text-3xl font-bold tracking-tight sm:text-4xl',
                    cambio > 0 ? 'text-accent' : 'text-muted-foreground',
                  )}>
                    {currency(cambio)}
                  </span>
                </div>
              </div>
            )}
            {(metodo !== 'Efectivo' || checkoutAccount !== null) && (
              <div className="space-y-2">
                <Label htmlFor="payment-amount" className="text-sm">
                  Monto de este pago ({usdCashPayment ? 'USD' : 'MXN'})
                </Label>
                <Input
                  id="payment-amount"
                  type="number"
                  min={usdCashPayment ? '0.0001' : '0.01'}
                  max={usdCashPayment && exchangeRate !== null ? (remainingAmount / exchangeRate).toFixed(4) : remainingAmount}
                  step={usdCashPayment ? '0.0001' : '0.01'}
                  inputMode="decimal"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="h-11 text-lg"
                />
                {usdCashPayment && exchangeRate !== null && (
                  <p className="text-xs text-muted-foreground">
                    Equivale a {currency(paymentValue)} MXN · Tipo de cambio: 1 USD = {currency(exchangeRate)} MXN
                  </p>
                )}
                <button
                  type="button"
                  className="text-xs text-primary underline-offset-4 hover:underline"
                  onClick={() => setPaymentAmount(formatPaymentAmount(suggestedPayment))}
                >
                  Usar importe sugerido por persona: {usdCashPayment && exchangeRate !== null
                    ? usdCurrency(suggestedPayment / exchangeRate)
                    : currency(suggestedPayment)}
                </button>
              </div>
            )}
            <div className="space-y-3 rounded-xl border border-border p-4">
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={splitEnabled}
                  onChange={(e) => {
                    const enabled = e.target.checked
                    setSplitEnabled(enabled)
                    const people = enabled ? 2 : 1
                    setSplitPeople(String(people))
                    setPaymentAmount(formatPaymentAmount(remainingAmount / Math.max(1, people - payments.length)))
                  }}
                  className="size-5 accent-[var(--gold)]"
                />
                <span className="text-sm font-semibold">Dividir la cuenta entre varias personas</span>
              </label>
              {splitEnabled && (
                <div className="space-y-2 pl-8">
                  <Label htmlFor="split-people" className="text-sm">Número de personas</Label>
                  <Input
                    id="split-people"
                    type="number"
                    min={2}
                    step={1}
                    value={splitPeople}
                    onChange={(e) => {
                      const people = Math.max(2, Number(e.target.value) || 2)
                      setSplitPeople(String(people))
                      setPaymentAmount(formatPaymentAmount(remainingAmount / Math.max(1, people - payments.length)))
                    }}
                    className="h-11"
                  />
                  <div className="flex justify-between rounded-lg bg-accent/10 px-3 py-2 text-sm">
                    <span className="text-muted-foreground">A pagar por persona</span>
                    <span className="font-semibold text-accent">
                      {usdCashPayment && exchangeRate !== null
                        ? usdCurrency(checkoutTotal / Math.max(2, Number(splitPeople) || 2) / exchangeRate)
                        : currency(checkoutTotal / Math.max(2, Number(splitPeople) || 2))}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setCheckoutOpen(false)}>
              Volver
            </Button>
            <Button onClick={confirmSale} className="gap-2" disabled={accountSaving}>
              <Printer className="size-4" />
              {checkoutAccount
                ? remainingAmount > 0 ? 'Abonar' : 'Cerrar cuenta e imprimir'
                : remainingAmount > 0.01 ? 'Registrar pago' : 'Confirmar e imprimir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={printConfirmOpen} onOpenChange={setPrintConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Enviar a imprimir comprobante</DialogTitle>
            <DialogDescription>
              La cuenta fue liquidada correctamente. El comprobante está en formato térmico de 80 mm. Selecciona la Epson TM-T20IV en el diálogo de impresión.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setPrintConfirmOpen(false)}>
              Ahora no
            </Button>
            <Button onClick={sendToPrint} className="gap-2">
              <Printer className="size-4" />
              Enviar a imprimir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="receipt-print-root" aria-hidden="true">
        {ticketToPrint && (
          <article className="receipt-print">
            <header className="receipt-center">
              <h1>{ticketHeader}</h1>
              {ticketRfc && <p>RFC: {ticketRfc}</p>}
              {ticketAddress && <p>{ticketAddress}</p>}
              {ticketPhone && <p>Tel. {ticketPhone}</p>}
              <p>COMPROBANTE DE VENTA</p>
            </header>
            <div className="receipt-divider" />
            <div className="receipt-row"><span>Folio</span><strong>{ticketToPrint.folio}</strong></div>
            <div className="receipt-row"><span>Fecha</span><span>{ticketToPrint.fecha}</span></div>
            <div className="receipt-row"><span>Hora</span><span>{ticketToPrint.hora}</span></div>
            <div className="receipt-divider" />
            <section className="receipt-items">
              {ticketToPrint.items.map((item, index) => (
                <div className="receipt-item" key={`${item.nombre}-${index}`}>
                  <p>{item.nombre}</p>
                  <div className="receipt-row">
                    <span>{item.cantidad} x {currency(item.precio)}</span>
                    <strong>{currency(item.importe)}</strong>
                  </div>
                </div>
              ))}
            </section>
            <div className="receipt-divider" />
            <div className="receipt-row"><span>Subtotal</span><span>{currency(ticketToPrint.subtotal)}</span></div>
            {ticketToPrint.descuento > 0 && (
              <div className="receipt-row"><span>Descuento</span><span>-{currency(ticketToPrint.descuento)}</span></div>
            )}
            <div className="receipt-row receipt-total"><strong>TOTAL</strong><strong>{currency(ticketToPrint.total)}</strong></div>
            <div className="receipt-divider" />
            <p className="receipt-label">PAGO{ticketToPrint.pagos.length > 1 ? 'S' : ''}</p>
            {ticketToPrint.pagos.map((payment) => (
              <div className="receipt-row" key={payment.id}>
                <span>{payment.metodo}{payment.tenderCurrency === 'USD' ? ' (USD)' : ''}</span>
                <span>
                  {payment.tenderCurrency === 'USD' && payment.tenderAmount !== undefined
                    ? `${usdCurrency(payment.tenderAmount)} · ${currency(payment.monto)}`
                    : currency(payment.monto)}
                </span>
              </div>
            ))}
            {ticketToPrint.pagadores > 1 && (
              <div className="receipt-row"><span>Personas</span><span>{ticketToPrint.pagadores}</span></div>
            )}
            <div className="receipt-divider" />
            <footer className="receipt-center">{ticketFooter}</footer>
          </article>
        )}
      </div>

      <div className="cash-cut-print-root" aria-hidden="true">
        <article className="receipt-print">
          <header className="receipt-center">
            <h1>{ticketHeader}</h1>
            <p>CORTE DE CAJA</p>
            <p>Responsable: {currentUsername}</p>
            {cutPrintDate && <p>Fecha del corte: {formatReceiptDateTime(cutPrintDate)}</p>}
            <p>Turno iniciado: {turnoInicio}</p>
            {cashSession && <p>Caja: {cashSession.register}</p>}
          </header>
          <div className="receipt-divider" />
          <p className="receipt-label">RESUMEN DEL TURNO</p>
          <div className="receipt-row"><span>Fondo inicial</span><span>{currency(cashSession?.openingAmount ?? 0)}</span></div>
          {(['Efectivo', 'Tarjeta', 'Transferencia'] as MetodoPago[]).map((paymentMethod) => (
            <div className="receipt-row" key={paymentMethod}>
              <span>{paymentMethod}</span>
              <span>{currency(porMetodo[paymentMethod])}</span>
            </div>
          ))}
          <div className="receipt-row"><span>Efectivo recibido (USD)</span><span>{usdCurrency(efectivoUsd)}</span></div>
          <div className="receipt-row receipt-total"><strong>Total del turno</strong><strong>{currency(totalTurno)}</strong></div>
          <div className="receipt-divider" />
          <p className="receipt-label">EFECTIVO</p>
          <div className="receipt-row">
            <span>Efectivo esperado</span>
            <span>{currency((cashSession?.openingAmount ?? 0) + porMetodo.Efectivo)}</span>
          </div>
          <div className="receipt-row">
            <span>Efectivo contado</span>
            <span>{cashCount.trim() && Number.isFinite(Number(cashCount)) ? currency(Number(cashCount)) : 'Sin capturar'}</span>
          </div>
          <div className="receipt-row">
            <span>Diferencia</span>
            <span>
              {cashCount.trim() && Number.isFinite(Number(cashCount))
                ? currency(Number(cashCount) - ((cashSession?.openingAmount ?? 0) + porMetodo.Efectivo))
                : 'Sin capturar'}
            </span>
          </div>
          <div className="receipt-divider" />
          <p className="receipt-label">VENTAS ({ventasTurno.length})</p>
          {ventasTurno.length > 0 ? (
            ventasTurno.map((sale) => (
              <div className="receipt-item" key={sale.id}>
                <p>{sale.folio} · {sale.hora}</p>
                <div className="receipt-row">
                  <span>{sale.metodo}</span>
                  <strong>{currency(sale.total)}</strong>
                </div>
              </div>
            ))
          ) : (
            <p>Sin ventas registradas.</p>
          )}
          {openAccountPayments.length > 0 && (
            <>
              <div className="receipt-divider" />
              <p className="receipt-label">ABONOS A CUENTAS ABIERTAS</p>
              {openAccounts.flatMap((account) => account.payments.map((payment) => (
                <div className="receipt-row" key={payment.id}>
                  <span>
                    {account.customerName} · {payment.method === 'cash' ? 'Efectivo' : payment.method === 'card' ? 'Tarjeta' : 'Transferencia'}
                    {payment.tenderCurrency === 'USD' ? ' (USD)' : ''}
                  </span>
                  <span>
                    {payment.tenderCurrency === 'USD'
                      ? `${usdCurrency(payment.tenderAmount)} · ${currency(payment.amount)}`
                      : currency(payment.amount)}
                  </span>
                </div>
              )))}
            </>
          )}
          <div className="receipt-divider" />
          <footer className="receipt-center">Fin del corte</footer>
        </article>
      </div>

      {/* Diálogo corte de caja */}
      <Dialog open={corteOpen} onOpenChange={(v) => { setCorteOpen(v); if (!v) setCorteConfirmado(false) }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardList className="size-5 text-primary" />
              Corte de caja
            </DialogTitle>
            <DialogDescription>
              Turno iniciado a las {turnoInicio} &middot; {ventasTurno.length} venta{ventasTurno.length !== 1 ? 's' : ''} registrada{ventasTurno.length !== 1 ? 's' : ''}
            </DialogDescription>
          </DialogHeader>

          {corteConfirmado ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <CheckCircle2 className="size-12 text-primary" />
              <p className="text-base font-semibold">Corte realizado correctamente</p>
              <p className="text-sm text-muted-foreground">
                El corte quedó guardado en Cortes con el detalle de sus ventas.
              </p>
              {cutResult && (
                <div className="w-full space-y-1 rounded-xl border border-border bg-muted/40 p-4 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Efectivo esperado</span><span>{currency(cutResult.expectedCash)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Efectivo contado</span><span>{currency(cutResult.closingCash)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Dólares recibidos</span><span>{usdCurrency(cutResult.totals.cashUsd)}</span></div>
                  <div className="flex justify-between font-semibold"><span>Diferencia</span><span className={cutResult.difference === 0 ? 'text-accent' : 'text-destructive'}>{currency(cutResult.difference)}</span></div>
                </div>
              )}
              <Button
                className="mt-2"
                onClick={async () => {
                  try {
                    await openCashSession()
                    setCorteOpen(false)
                    setCorteConfirmado(false)
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'No se pudo iniciar un nuevo turno')
                  }
                }}
              >
                Iniciar nuevo turno
              </Button>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <div className="rounded-xl border border-border bg-muted/40 p-4">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    Resumen del turno
                  </p>
                  <div className="space-y-2 text-sm">
                    {(['Efectivo', 'Tarjeta', 'Transferencia'] as MetodoPago[]).map((m) => (
                      <div key={m} className="flex items-center justify-between">
                        <span className="text-muted-foreground">{m}</span>
                        <span className="font-medium">{currency(porMetodo[m])}</span>
                      </div>
                    ))}
                    <Separator className="my-1" />
                    <div className="flex items-center justify-between text-base font-semibold">
                      <span>Total del turno</span>
                      <span className="text-primary">{currency(totalTurno)}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Efectivo recibido en dólares</span>
                      <span className="font-semibold">{usdCurrency(efectivoUsd)}</span>
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="closing-cash">Efectivo contado en caja</Label>
                  <Input
                    id="closing-cash"
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashCount}
                    onChange={(event) => setCashCount(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Efectivo esperado: {currency((cashSession?.openingAmount ?? 0) + porMetodo.Efectivo)}
                  </p>
                </div>

                {ventasTurno.length > 0 ? (
                  <div className="max-h-52 overflow-y-auto rounded-xl border border-border">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted/80 backdrop-blur-sm">
                        <tr className="border-b border-border">
                          <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Folio</th>
                          <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Hora</th>
                          <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Método</th>
                          <th className="px-3 py-2 text-right font-semibold text-muted-foreground">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ventasTurno.map((v, idx) => (
                          <tr
                            key={v.folio}
                            className={cn(
                              'border-b border-border/50 last:border-0',
                              idx % 2 === 0 ? 'bg-card' : 'bg-muted/20',
                            )}
                          >
                            <td className="px-3 py-2 font-mono font-medium text-primary">{v.folio}</td>
                            <td className="px-3 py-2 text-muted-foreground">{v.hora}</td>
                            <td className="px-3 py-2 text-muted-foreground">{v.metodo}</td>
                            <td className="px-3 py-2 text-right font-semibold">{currency(v.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                    No hay ventas registradas en este turno aún.
                  </div>
                )}
              </div>

              <DialogFooter className="flex-row flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setCorteOpen(false)}>
                  Volver
                </Button>
                <Button variant="outline" onClick={imprimirCorte} className="gap-2">
                  <Printer className="size-4" />
                  Imprimir
                </Button>
                <Button
                  onClick={hacerCorte}
                  disabled={!cashSessionReady || corteSaving}
                  className="gap-2"
                >
                  {corteSaving ? 'Guardando corte...' : 'Hacer corte y enviar'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  BarChart3,
  Boxes,
  ChevronUp,
  ClipboardList,
  Handshake,
  IdCard,
  LayoutDashboard,
  LogOut,
  Settings,
  ShoppingCart,
  Wifi,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ThemeToggle } from '@/components/theme-toggle'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { AuthRole } from '@/lib/roles'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const PRIMARY_NAV = [
  { label: 'Punto de Venta', href: '/pos', icon: ShoppingCart, ready: true },
  { label: 'Inventario', href: '/inventario', icon: Boxes, ready: true },
  { label: 'Membresías', href: '/membresias', icon: IdCard, ready: true },
]

const MORE_NAV = [
  { label: 'Dashboard', href: '/', icon: LayoutDashboard, ready: true },
  { label: 'Cortes', href: '/cortes', icon: ClipboardList, ready: true },
  { label: 'Patrocinadores', href: '/patrocinadores', icon: Handshake, ready: true },
  { label: 'Reportes', href: '/reportes', icon: BarChart3, ready: true },
  { label: 'Configuración', href: '/configuracion', icon: Settings, ready: true },
]

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/'
  return pathname.startsWith(href)
}

export function AppShell({ children, role: initialRole }: { children: React.ReactNode; role: AuthRole }) {
  const pathname = usePathname()
  const router = useRouter()
  const [moreOpen, setMoreOpen] = useState(false)
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [role, setRole] = useState<AuthRole>(initialRole)
  const [username, setUsername] = useState('Usuario')
  const moreRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch('/api/auth/session', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return
        const user = await response.json() as { role?: AuthRole; username?: string }
        if (user.role) setRole(user.role)
        if (user.username) setUsername(user.username)
      })
      .catch((error: unknown) => console.error('No se pudo cargar el usuario actual', error))
  }, [])

  const isAdmin = role === 'admin'
  const isCuts = role === 'cuts'
  const posLabel = role === 'snacks'
    ? 'Punto de Venta · Snack y Bebidas'
    : role === 'beverages'
      ? 'Punto de Venta · Licuados'
      : 'Punto de Venta'
  const visiblePrimaryNav = isCuts
    ? [{ label: 'Cortes', href: '/cortes', icon: ClipboardList, ready: true }]
    : isAdmin
    ? PRIMARY_NAV
    : [{ ...PRIMARY_NAV[0], label: posLabel }]
  const visibleMoreNav = isAdmin ? MORE_NAV : []

  // Find current page label
  const allNav = [...visiblePrimaryNav, ...visibleMoreNav]
  const current = allNav.find((i) => isActive(pathname, i.href))
  const moreIsActive = visibleMoreNav.some((i) => isActive(pathname, i.href))

  async function handleLogout() {
    setLoggingOut(true)
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error ?? 'No se pudo cerrar sesión')
      setLogoutConfirmOpen(false)
      router.replace('/login')
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cerrar sesión')
    } finally {
      setLoggingOut(false)
    }
  }

  // Close "Más" popover on outside click
  useEffect(() => {
    function handle(e: MouseEvent) {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false)
      }
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [])

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Topbar */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-md md:px-6">
        {/* Logo */}
        <div className="flex items-center gap-2.5">
          <div className="relative size-8 shrink-0 overflow-hidden rounded-md bg-sidebar">
            <Image
              src="/logolacima-nobg.png"
              alt="La Cima Padel Club"
              fill
              className="object-contain p-0.5"
              sizes="32px"
            />
          </div>
        </div>

        <div className="mx-3 h-5 w-px bg-border" />

        <h1 className="text-sm font-semibold tracking-tight text-foreground">
          {current?.label ?? 'Dashboard'}
        </h1>

        <div className="ml-auto flex items-center gap-1">
          <span className="mr-1 hidden items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-accent sm:flex">
            <Wifi className="size-3" />
            En línea
          </span>
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Menú de usuario: ${username}`}
              className="ml-1 flex items-center gap-2 rounded-full border border-border bg-card px-2.5 py-1.5 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="size-6">
                <AvatarFallback className="bg-primary text-primary-foreground text-[10px] font-bold">
                  {username.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setLogoutConfirmOpen(true)}
              >
                <LogOut />
                Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <Dialog open={logoutConfirmOpen} onOpenChange={(open) => !loggingOut && setLogoutConfirmOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar cierre de sesión</DialogTitle>
            <DialogDescription>¿Estás seguro de que quieres cerrar sesión?</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={loggingOut} onClick={() => setLogoutConfirmOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" disabled={loggingOut} onClick={handleLogout}>
              {loggingOut ? 'Cerrando sesión…' : 'Sí, cerrar sesión'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Page content — leaves space for bottom nav */}
      <main className="flex-1 overflow-auto px-4 pb-28 pt-4 md:px-6 md:pb-32 md:pt-6">{children}</main>

      {/* Bottom navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex min-h-16 items-stretch border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)]"
        aria-label="Navegación principal"
      >
        {visiblePrimaryNav.map((item) => {
          const active = isActive(pathname, item.href)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-1 flex-col items-center justify-center gap-1 py-3 text-[10px] font-medium transition-colors',
                active
                  ? 'text-sidebar-primary'
                  : 'text-sidebar-foreground/60 hover:text-sidebar-foreground',
              )}
              aria-current={active ? 'page' : undefined}
            >
              <Icon className={cn('size-5', active && 'drop-shadow-sm')} />
              <span className="truncate">{item.href === '/pos' && role === 'snacks' ? 'Snack y Bebidas' : item.href === '/pos' && role === 'beverages' ? 'Licuados' : item.label === 'Punto de Venta' ? 'Venta' : item.label}</span>
            </Link>
          )
        })}

        {/* Más */}
        {!isCuts && (
          <div ref={moreRef} className="relative flex flex-1">
          <button
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            className={cn(
              'flex w-full flex-col items-center justify-center gap-1 py-3 text-[10px] font-medium transition-colors',
              moreIsActive || moreOpen
                ? 'text-sidebar-primary'
                : 'text-sidebar-foreground/60 hover:text-sidebar-foreground',
            )}
          >
            <ChevronUp
              className={cn(
                'size-5 transition-transform duration-200',
                moreOpen ? 'rotate-180' : 'rotate-0',
              )}
            />
            <span>Más</span>
          </button>

          {/* Popover */}
          {moreOpen && (
            <div
              role="menu"
              className="absolute bottom-full right-0 mb-1 w-52 rounded-xl border border-sidebar-border bg-sidebar shadow-2xl shadow-black/40 overflow-hidden"
            >
              {visibleMoreNav.map((item) => {
                const active = isActive(pathname, item.href)
                const Icon = item.icon
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    role="menuitem"
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      'flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors',
                      active
                        ? 'bg-sidebar-accent text-sidebar-primary'
                        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                    )}
                  >
                    <Icon className="size-4.5 shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    {!item.ready && (
                      <span className="rounded-full bg-sidebar-border px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-sidebar-foreground/40">
                        Pronto
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>
          )}
          </div>
        )}
      </nav>
    </div>
  )
}

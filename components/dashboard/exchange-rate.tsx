'use client'

import { Pencil, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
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

type ExchangeRateResponse = {
  rate: number | null
  updatedAt: string | null
  canEdit?: boolean
  error?: string
}

function formatUpdatedAt(value: string | null) {
  if (!value) return 'Sin actualizar'
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Mexico_City',
  }).format(new Date(value))
}

export function ExchangeRate() {
  const [rate, setRate] = useState<number | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [rateInput, setRateInput] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/exchange-rate', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json() as ExchangeRateResponse
        if (!response.ok) throw new Error(result.error ?? 'No se pudo consultar el tipo de cambio')
        setRate(result.rate)
        setUpdatedAt(result.updatedAt)
        setCanEdit(result.canEdit === true)
      })
      .catch((error: unknown) => {
        console.error('No se pudo cargar el tipo de cambio', error)
        toast.error(error instanceof Error ? error.message : 'No se pudo consultar el tipo de cambio')
      })
      .finally(() => setLoading(false))
  }, [])

  async function saveRate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextRate = Number(rateInput)
    if (!Number.isFinite(nextRate) || nextRate <= 0) {
      toast.error('Ingresa un tipo de cambio mayor que cero')
      return
    }

    setSaving(true)
    try {
      const response = await fetch('/api/exchange-rate', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rate: nextRate }),
      })
      const result = await response.json() as ExchangeRateResponse
      if (!response.ok) throw new Error(result.error ?? 'No se pudo guardar el tipo de cambio')
      setRate(result.rate)
      setUpdatedAt(result.updatedAt)
      setRateInput('')
      setDialogOpen(false)
      toast.success('Tipo de cambio actualizado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el tipo de cambio')
    } finally {
      setSaving(false)
    }
  }

  function openEditor() {
    setRateInput(rate === null ? '' : String(rate))
    setDialogOpen(true)
  }

  return (
    <>
      <Card className="min-w-60 gap-2 p-4 sm:min-w-72">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Tipo de cambio USD</p>
            <p className="mt-1 text-lg font-semibold tracking-tight">
              {loading ? 'Cargando…' : rate === null ? 'Sin configurar' : `1 USD = $${rate.toLocaleString('es-MX')} MXN`}
            </p>
          </div>
          {canEdit && (
            <Button type="button" variant="outline" size="icon-sm" aria-label="Editar tipo de cambio" onClick={openEditor}>
              <Pencil />
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Última actualización: {loading ? '—' : formatUpdatedAt(updatedAt)}
        </p>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={(open) => !saving && setDialogOpen(open)}>
        <DialogContent>
          <form onSubmit={saveRate}>
            <DialogHeader>
              <DialogTitle>Actualizar tipo de cambio USD</DialogTitle>
              <DialogDescription>
                Define cuántos pesos mexicanos equivale un dólar. El cambio se reflejará para todos los usuarios.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-4">
              <Label htmlFor="exchange-rate">Pesos mexicanos por USD</Label>
              <Input
                id="exchange-rate"
                type="number"
                min="0.000001"
                step="any"
                required
                value={rateInput}
                onChange={(event) => setRateInput(event.target.value)}
                placeholder="Ej. 17.50"
                disabled={saving}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving || !rateInput || Number(rateInput) <= 0}>
                <Save />
                {saving ? 'Guardando…' : 'Guardar tipo de cambio'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

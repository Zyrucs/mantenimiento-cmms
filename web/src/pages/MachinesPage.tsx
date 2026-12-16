import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { isOpen, useMachines, useOrders } from '../lib/data'
import { normMachineKey, useHojasVida } from '../lib/planData'
import { machineStatus } from '../lib/labels'
import { MachineForm } from '../components/MachineForm'
import { Button, Card, EmptyState, Input, PageHeader, Pill, Select, Spinner } from '../components/ui'

export const areaOf = (location: string | null) => (location ?? 'Sin área').replace(' · Planta Gilpa', '')

export function MachinesPage() {
  const { profile } = useAuth()
  const isJefe = profile?.role === 'JEFE'
  const navigate = useNavigate()
  const machinesQ = useMachines()
  const orders = useOrders().data ?? []
  const hojasVida = useHojasVida().data ?? []

  const [search, setSearch] = useState('')
  const [area, setArea] = useState('')
  const [status, setStatus] = useState('')
  const [creating, setCreating] = useState(false)

  const machines = machinesQ.data ?? []
  const hvByKey = useMemo(() => new Map(hojasVida.map(h => [h.key, h])), [hojasVida])
  const areas = useMemo(() => [...new Set(machines.map(m => areaOf(m.location)))].sort((a, b) => a.localeCompare(b, 'es')), [machines])
  const locations = useMemo(() => [...new Set(machines.map(m => m.location).filter(Boolean) as string[])].sort(), [machines])
  const openOrderMachines = useMemo(() => new Set(orders.filter(isOpen).map(o => o.machine_id)), [orders])

  const q = search.trim().toLowerCase()
  const list = machines.filter(m => {
    const hv = hvByKey.get(normMachineKey(m.name))
    return (
      (!area || areaOf(m.location) === area) &&
      (!status || m.status === status) &&
      (!q || [m.name, m.code, hv?.brand ?? m.brand, hv?.model ?? m.model, ...(hv?.secciones.map(s => s.title) ?? [])]
        .some(v => v?.toLowerCase().includes(q)))
    )
  })

  if (machinesQ.isLoading) return <Spinner />
  if (machinesQ.isError) return <Card><p className="p-5 text-sm text-red-400">No se pudieron cargar las máquinas.</p></Card>

  const qrHref = `/etiquetas${area ? `?area=${encodeURIComponent(area)}` : ''}`

  return (
    <>
      <PageHeader
        title="Máquinas y Hojas de vida"
        subtitle={`${machines.length} máquinas en ${areas.length} áreas`}
        actions={
          <div className="flex gap-2">
            <Link to={qrHref} target="_blank"><Button variant="secondary">Imprimir QR</Button></Link>
            {isJefe && <Button onClick={() => setCreating(true)}>+ Nueva máquina</Button>}
          </div>
        }
      />

      <div className="grid sm:grid-cols-[1fr_200px_180px] gap-3 mb-5">
        <Input placeholder="Buscar máquina, código, marca o sección…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Buscar máquinas" />
        <Select value={area} onChange={e => setArea(e.target.value)} aria-label="Área">
          <option value="">Todas las áreas</option>
          {areas.map(a => <option key={a} value={a}>{a}</option>)}
        </Select>
        <Select value={status} onChange={e => setStatus(e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          <option value="OPERATIVA">Operativa</option>
          <option value="EN_MANTENIMIENTO">En mantenimiento</option>
          <option value="PARADA">Parada</option>
        </Select>
      </div>

      {list.length === 0 ? (
        <Card><EmptyState title="No hay máquinas" text="Ninguna máquina coincide con los filtros." /></Card>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3.5 sm-stagger">
          {list.map(m => {
            const st = machineStatus(m.status)
            const hv = hvByKey.get(normMachineKey(m.name))
            const brandModel = [hv?.brand || m.brand, hv?.model || m.model].filter(Boolean).join(' ')
            return (
              <Link
                key={m.id}
                to={`/maquinas/${m.id}`}
                className="bg-surface rounded-xl ring-1 ring-line shadow-card p-3.5 sm-card-in hover:-translate-y-0.5 hover:shadow-raised hover:ring-brand/40 transition-all duration-200 flex gap-3.5 items-start"
              >
                {hv?.photo && (
                  <img
                    src={hv.photo}
                    alt={m.name}
                    loading="lazy"
                    className="w-16 h-16 rounded-lg object-cover bg-subtle ring-1 ring-line-soft shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{m.name}</p>
                      <p className="text-xs text-muted truncate">{m.code} · {areaOf(m.location)}</p>
                    </div>
                    <Pill tone={st.tone}>{st.label}</Pill>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-2.5 text-xs text-muted">
                    <span className="truncate">{brandModel || 'Sin marca registrada'}</span>
                    {openOrderMachines.has(m.id) ? (
                      <span className="text-amber-700 dark:text-amber-300 font-semibold whitespace-nowrap">Orden abierta</span>
                    ) : hv ? (
                      <span className="text-brand font-medium whitespace-nowrap">{hv.secciones.length} sec.</span>
                    ) : null}
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}

      <MachineForm open={creating} machine={null} areas={locations}
        onClose={() => setCreating(false)} onSaved={id => { setCreating(false); navigate(`/maquinas/${id}`) }} />
    </>
  )
}

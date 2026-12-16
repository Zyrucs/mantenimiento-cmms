import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ClipboardCheck, ListChecks, ShieldAlert } from 'lucide-react'
import { useAuth } from '../lib/auth'
import {
  addLifeEvent, isOpen, useLifeEvents, useMachine, useMachineOrders, useMachines,
} from '../lib/data'
import {
  normMachineKey, toggleActivityDone, useHojaVida, usePlanActivities,
} from '../lib/planData'
import { ALL_FREQUENCIES } from '../lib/calendar'
import { machineStatus, orderStatus } from '../lib/labels'
import { formatDateTime } from '../lib/time'
import { MachineForm } from '../components/MachineForm'
import { OrderDetail } from '../components/OrderDetail'
import { MachineSchedule } from '../components/MachineSchedule'
import { HojaVidaViewer } from '../components/HojaVidaViewer'
import { FreqPill } from '../components/MonthCalendar'
import { QrCode, machineReportUrl } from '../components/QrCode'
import { Button, Card, EmptyState, Field, Input, Pill, Segmented, Select, Spinner, Table, Textarea } from '../components/ui'
import { areaOf } from './MachinesPage'

const EVENT_LABEL: Record<string, string> = {
  REPARACION_CERRADA: 'Reparación', ESTADO: 'Cambio de estado', NOTA: 'Nota', INSPECCION: 'Inspección', CAMBIO_REPUESTO: 'Repuesto',
}

type DetailTab = 'hv' | 'actividades' | 'calendario' | 'historial'

function Spec({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-sm mt-0.5">{value || <span className="text-faint">—</span>}</dd>
    </div>
  )
}

export function MachineDetailPage() {
  const id = Number(useParams().id)
  const { profile } = useAuth()
  const isJefe = profile?.role === 'JEFE'
  const qc = useQueryClient()
  const machineQ = useMachine(id)
  const ordersQ = useMachineOrders(id)
  const eventsQ = useLifeEvents(id)
  const allMachines = useMachines().data ?? []
  const activitiesQ = usePlanActivities()

  const [tab, setTab] = useState<DetailTab>('hv')
  const [editing, setEditing] = useState(false)
  const [orderId, setOrderId] = useState<number | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState({ title: '', description: '', parts: '', type: 'NOTA' })
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)

  // Activity filter state inside machine page
  const [actSection, setActSection] = useState('')
  const [actFreq, setActFreq] = useState('')
  const [actSearch, setActSearch] = useState('')
  const [busyItem, setBusyItem] = useState<number | null>(null)

  const m = machineQ.data
  const hvQ = useHojaVida(m?.id, m?.name)

  const locations = useMemo(() => [...new Set(allMachines.map(x => x.location).filter(Boolean) as string[])].sort(), [allMachines])

  // Activities for this machine (by machineId or normalized name)
  const machineActivities = useMemo(() => {
    if (!m) return []
    const key = normMachineKey(m.name)
    return (activitiesQ.data?.items ?? []).filter(
      a => a.machineId === m.id || normMachineKey(a.machine) === key,
    )
  }, [activitiesQ.data, m])

  const actSections = useMemo(
    () => [...new Set(machineActivities.map(a => a.section))].sort((a, b) => a.localeCompare(b, 'es')),
    [machineActivities],
  )

  const filteredActivities = useMemo(() => {
    const q = actSearch.trim().toLowerCase()
    return machineActivities.filter(
      a =>
        (!actSection || a.section === actSection) &&
        (!actFreq || a.frequency === actFreq) &&
        (!q || a.activity.toLowerCase().includes(q) || a.section.toLowerCase().includes(q) || a.responsible.toLowerCase().includes(q)),
    )
  }, [machineActivities, actSection, actFreq, actSearch])

  const dailyCount = useMemo(
    () => machineActivities.filter(a => a.frequency === 'Diaria').length,
    [machineActivities],
  )

  if (machineQ.isLoading) return <Spinner />
  if (!m) {
    return <Card><EmptyState title="Máquina no encontrada" action={<Link to="/maquinas"><Button variant="secondary">Volver a máquinas</Button></Link>} /></Card>
  }

  const hv = hvQ.data
  const orders = ordersQ.data ?? []
  const openOrder = orders.find(isOpen)
  const st = machineStatus(m.status)
  const selectedOrder = orders.find(o => o.id === orderId) ?? null
  const finished = orders.filter(o => !isOpen(o))
  const totalRepairMin = finished.reduce((s, o) => s + Math.max(0, Number(o.repair_minutes) || 0), 0)

  const submitNote = async (e: FormEvent) => {
    e.preventDefault()
    if (!note.title.trim()) { setNoteError('Escribe un título.'); return }
    setNoteBusy(true); setNoteError(null)
    try {
      await addLifeEvent(m.id, note.type, note.title, note.description, note.parts)
      await qc.invalidateQueries({ queryKey: ['life_events', m.id] })
      setNote({ title: '', description: '', parts: '', type: 'NOTA' })
      setNoteOpen(false)
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setNoteBusy(false)
    }
  }

  const handleToggleActivity = async (itemNo: number, currentlyDone: boolean) => {
    setBusyItem(itemNo)
    try {
      await toggleActivityDone(itemNo, !currentlyDone, profile?.full_name ?? '', activitiesQ.data?.source ?? 'local')
      await qc.invalidateQueries({ queryKey: ['plan_activities'] })
    } finally {
      setBusyItem(null)
    }
  }

  return (
    <>
      <Link to="/maquinas" className="text-sm text-muted hover:text-ink">← Máquinas</Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mt-2 mb-5">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-[22px] font-semibold tracking-tight">{m.name}</h1>
            <Pill tone={st.tone}>{st.label}</Pill>
          </div>
          <p className="text-muted mt-0.5">{m.code} · {areaOf(m.location)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {dailyCount > 0 && (
            <Link to={`/checklist?maquina=${m.id}`}>
              <Button variant="secondary" icon={ClipboardCheck}>Checklist diario ({dailyCount})</Button>
            </Link>
          )}
          {isJefe && <Button variant="secondary" onClick={() => setEditing(true)}>Editar</Button>}
          {openOrder
            ? <Button onClick={() => setOrderId(openOrder.id)}>Abrir orden {openOrder.order_number}</Button>
            : <Link to={`/reportar/${encodeURIComponent(m.code)}`}><Button>Reportar falla</Button></Link>}
        </div>
      </div>

      {/* Navigation tabs */}
      <div className="mb-5 overflow-x-auto pb-1">
        <Segmented<DetailTab>
          label="Vistas de la máquina"
          value={tab}
          onChange={setTab}
          options={[
            ['hv', hv ? `Hoja de vida (${hv.secciones.length} sec.)` : 'Ficha técnica'],
            ['actividades', `Actividades (${machineActivities.length})`],
            ['calendario', 'Calendario'],
            ['historial', `Órdenes e historial (${orders.length})`],
          ]}
        />
      </div>

      <div className="grid lg:grid-cols-[1fr_256px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          {/* TAB 1: Hoja de vida completa en la app */}
          {tab === 'hv' && (
            <>
              {hvQ.isLoading ? (
                <Spinner label="Cargando hoja de vida…" />
              ) : hv ? (
                <HojaVidaViewer hv={hv} />
              ) : null}

              <Card title="Datos registrados en CMMS">
                <dl className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <Spec label="Marca" value={hv?.brand || m.brand} />
                  <Spec label="Modelo" value={hv?.model || m.model} />
                  <Spec label="Serie" value={hv?.serial || m.serial_number} />
                  <Spec label="Año / Instalación" value={hv?.year || m.install_date} />
                  <Spec label="Voltaje" value={hv?.voltage || m.voltage} />
                  <Spec label="Potencia" value={m.power_kw} />
                  <Spec label="Criticidad" value={m.criticality} />
                  <Spec label="Proveedor" value={m.supplier} />
                  <Spec label="Tiempo total de reparación" value={`${Math.round(totalRepairMin)} min en ${finished.length} órdenes`} />
                </dl>
                {(m.critical_parts || m.life_notes) && (
                  <dl className="px-4 pb-4 grid gap-4 border-t border-line-soft pt-4">
                    {m.critical_parts && <Spec label="Repuestos críticos" value={m.critical_parts} />}
                    {m.life_notes && <Spec label="Notas" value={m.life_notes} />}
                  </dl>
                )}
              </Card>
            </>
          )}

          {/* TAB 2: Actividades de esta máquina filtradas por sección y frecuencia */}
          {tab === 'actividades' && (
            <Card
              title={`Plan de actividades por sección (${filteredActivities.length} de ${machineActivities.length})`}
              actions={
                <Link to={`/actividades?maquina=${m.id}`} className="text-xs font-semibold text-brand hover:underline">
                  Abrir en Consulta completa →
                </Link>
              }
            >
              <div className="p-4 border-b border-line-soft bg-subtle/60 grid sm:grid-cols-[1fr_200px_150px] gap-2.5">
                <Input
                  value={actSearch}
                  onChange={e => setActSearch(e.target.value)}
                  placeholder="Buscar actividad o responsable…"
                  className="h-9 text-[13px]"
                  aria-label="Buscar actividades"
                />
                <Select value={actSection} onChange={e => setActSection(e.target.value)} className="h-9 text-[13px]" aria-label="Sección">
                  <option value="">Todas las secciones ({actSections.length})</option>
                  {actSections.map(s => <option key={s} value={s}>{s}</option>)}
                </Select>
                <Select value={actFreq} onChange={e => setActFreq(e.target.value)} className="h-9 text-[13px]" aria-label="Frecuencia">
                  <option value="">Todas</option>
                  {ALL_FREQUENCIES.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                </Select>
              </div>

              {activitiesQ.isLoading ? (
                <Spinner />
              ) : filteredActivities.length === 0 ? (
                <EmptyState icon={ListChecks} title="Sin actividades" text="Ninguna actividad coincide con los filtros seleccionados." />
              ) : (
                <ul className="divide-y divide-line-soft max-h-[68vh] overflow-y-auto">
                  {filteredActivities.map(a => {
                    const done = Boolean(a.lastDoneAt)
                    const isLoto = a.condition.toLowerCase().includes('loto') || a.condition.toLowerCase().includes('parada')
                    return (
                      <li key={a.item} className={`px-4 py-3 flex items-start gap-3 ${busyItem === a.item ? 'opacity-60' : ''}`}>
                        <input
                          type="checkbox"
                          checked={done}
                          disabled={busyItem === a.item}
                          onChange={() => handleToggleActivity(a.item, done)}
                          className="mt-1 w-4 h-4 accent-[var(--color-brand)] cursor-pointer shrink-0"
                          aria-label={`Marcar realizada actividad ${a.item}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-brand bg-brand-tint px-2 py-0.5 rounded">
                              {a.section}
                            </span>
                            <FreqPill frequency={a.frequency} />
                            <span className="text-[11px] text-muted">{a.type} · {a.responsible}</span>
                            {isLoto && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 ring-amber-600/20 dark:text-amber-300 dark:bg-amber-500/15 dark:ring-amber-400/25 ring-1 px-1.5 py-0.5 rounded">
                                <ShieldAlert size={11} /> LOTO
                              </span>
                            )}
                          </div>
                          <p className={`text-sm whitespace-pre-line ${done ? 'line-through text-muted' : 'text-ink'}`}>
                            {a.activity}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          )}

          {/* TAB 3: Calendario de esta máquina (sin diarias) */}
          {tab === 'calendario' && <MachineSchedule machineId={m.id} />}

          {/* TAB 4: Órdenes e Historial */}
          {tab === 'historial' && (
            <>
              <Card title={`Órdenes (${orders.length})`}>
                {orders.length === 0 ? <EmptyState title="Sin órdenes" text="Esta máquina no tiene órdenes registradas." /> : (
                  <Table head={['Orden', 'Falla', 'Reportada', 'Tiempo', 'Estado']}>
                    {orders.map(o => {
                      const os = orderStatus(o.status)
                      return (
                        <tr key={o.id} onClick={() => setOrderId(o.id)} className="cursor-pointer hover:bg-subtle"
                          tabIndex={0} onKeyDown={e => e.key === 'Enter' && setOrderId(o.id)}>
                          <td className="font-medium whitespace-nowrap">{o.order_number}</td>
                          <td className="max-w-[240px]"><span className="line-clamp-1">{o.description}</span></td>
                          <td className="whitespace-nowrap text-ink-soft">{formatDateTime(o.reported_at)}</td>
                          <td className="whitespace-nowrap">{Math.round(Math.max(0, Number(o.repair_minutes) || 0))} min</td>
                          <td><Pill tone={os.tone}>{os.label}</Pill></td>
                        </tr>
                      )
                    })}
                  </Table>
                )}
              </Card>

              <Card title="Historial de intervenciones" actions={!noteOpen && <Button variant="secondary" className="h-8" onClick={() => setNoteOpen(true)}>+ Agregar nota</Button>}>
                {noteOpen && (
                  <form onSubmit={submitNote} className="p-4 space-y-3 border-b border-line bg-subtle/60">
                    <div className="grid sm:grid-cols-[1fr_180px] gap-3">
                      <Field label="Título"><Input value={note.title} onChange={e => setNote({ ...note, title: e.target.value })} placeholder="Cambio de correa principal" /></Field>
                      <Field label="Tipo">
                        <select value={note.type} onChange={e => setNote({ ...note, type: e.target.value })}
                          className="w-full rounded-lg border border-line bg-surface px-3 h-10 text-sm">
                          <option value="NOTA">Nota</option><option value="INSPECCION">Inspección</option><option value="CAMBIO_REPUESTO">Cambio de repuesto</option>
                        </select>
                      </Field>
                    </div>
                    <Field label="Detalle"><Textarea value={note.description} onChange={e => setNote({ ...note, description: e.target.value })} className="min-h-16" /></Field>
                    <Field label="Repuestos" hint="Opcional"><Input value={note.parts} onChange={e => setNote({ ...note, parts: e.target.value })} /></Field>
                    {noteError && <p role="alert" className="text-sm text-red-400">{noteError}</p>}
                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="secondary" onClick={() => { setNoteOpen(false); setNoteError(null) }}>Cancelar</Button>
                      <Button type="submit" disabled={noteBusy}>{noteBusy ? 'Guardando…' : 'Guardar nota'}</Button>
                    </div>
                  </form>
                )}
                {(eventsQ.data ?? []).length === 0 ? <EmptyState title="Sin registros" text="Aquí aparecen las reparaciones cerradas y las notas." /> : (
                  <ol className="p-4 space-y-4">
                    {eventsQ.data!.map(ev => (
                      <li key={ev.id} className="flex gap-3">
                        <span className="mt-1.5 w-2 h-2 rounded-full bg-brand shrink-0" aria-hidden />
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{ev.title}</p>
                          <p className="text-xs text-muted">
                            {EVENT_LABEL[ev.event_type] ?? ev.event_type} · {formatDateTime(ev.created_at)}{ev.created_by ? ` · ${ev.created_by}` : ''}
                          </p>
                          {ev.description && <p className="text-sm text-ink-soft mt-1">{ev.description}</p>}
                          {ev.parts_replaced && <p className="text-xs text-muted mt-1">Repuestos: {ev.parts_replaced}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>
            </>
          )}
        </div>

        {/* Right rail: QR + quick summary */}
        <div className="space-y-4">
          <Card title="Código QR">
            <div className="p-4 flex flex-col items-center text-center gap-2">
              <QrCode value={machineReportUrl(m.code)} size={172} />
              <p className="text-xs text-muted">Escanéalo para reportar una falla en esta máquina.</p>
              <Link to={`/etiquetas?ids=${m.id}`} target="_blank" className="text-sm text-brand font-semibold hover:underline">Imprimir etiqueta</Link>
            </div>
          </Card>

          <Card title="Resumen del plan">
            <dl className="p-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Secciones (HV)</dt>
                <dd className="font-semibold">{hv?.secciones.length ?? 0}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Checklist diario</dt>
                <dd className="font-semibold">{dailyCount} ítems</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Plan periódico</dt>
                <dd className="font-semibold">{machineActivities.length - dailyCount} act.</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Órdenes registradas</dt>
                <dd className="font-semibold">{orders.length}</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>

      <MachineForm open={editing} machine={m} areas={locations} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />
      <OrderDetail order={selectedOrder} machine={m} onClose={() => setOrderId(null)} />
    </>
  )
}

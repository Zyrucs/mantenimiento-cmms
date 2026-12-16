import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CalendarPlus, ClipboardCheck, Clock, Sparkles, Trash2 } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useMachines } from '../lib/data'
import {
  FREQUENCIES, detectConflicts, endDateOf, findNextFreeDate, freqRank, indexByDate, longDate, monthRange, shortDate,
  type DayEntry,
} from '../lib/calendar'
import {
  createScheduleEvent, deleteScheduleEvent, nextCalendarDate, saveMaintenanceDuration, updateScheduleEvent,
  useCalendarSchedule, useMaintenanceDurations, usePlanActivities,
  type AreaDuration, type ExtendedScheduleItem,
} from '../lib/planData'
import { bogotaParts } from '../lib/time'
import { ActivityRow } from '../components/ActivityRow'
import { FreqPill, FrequencyLegend, MonthCalendar, MonthNav } from '../components/MonthCalendar'
import { Button, Card, EmptyState, Field, Input, Modal, PageHeader, Segmented, Select, Spinner, Table, Textarea } from '../components/ui'
import { areaOf } from './MachinesPage'

type CalTab = 'calendario' | 'duraciones'

export function CalendarPage() {
  const { profile } = useAuth()
  const isJefe = profile?.role === 'JEFE'
  const qc = useQueryClient()
  const today = bogotaParts().date

  // Start on 2027-01 if we are still in 2026 so the 2027 plan is immediately visible
  const [tab, setTab] = useState<CalTab>('calendario')
  const [ym, setYm] = useState(() => ({
    y: Math.max(2027, Number(today.slice(0, 4))),
    m: Number(today.slice(0, 4)) >= 2027 ? Number(today.slice(5, 7)) - 1 : 0,
  }))
  const [area, setArea] = useState('')
  const [machineId, setMachineId] = useState('')
  const [frequency, setFrequency] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [openMachine, setOpenMachine] = useState<number | null>(null)
  const [jumping, setJumping] = useState(false)

  // Edit / Create modal state (Jefe only)
  const [editing, setEditing] = useState<ExtendedScheduleItem | null>(null)
  const [creating, setCreating] = useState(false)
  const [formDate, setFormDate] = useState('')
  const [formFreq, setFormFreq] = useState('Mensual')
  const [formManualDays, setFormManualDays] = useState('')
  const [formActivity, setFormActivity] = useState('')
  const [formMachineId, setFormMachineId] = useState('')
  const [formBusy, setFormBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Durations editor drafts (Jefe only)
  const [durDrafts, setDurDrafts] = useState<Record<string, AreaDuration>>({})
  const [savingDurArea, setSavingDurArea] = useState<string | null>(null)
  const [durSavedMsg, setDurSavedMsg] = useState<string | null>(null)

  const { from, to } = monthRange(ym.y, ym.m)
  const durQ = useMaintenanceDurations()
  const durations = durQ.data?.items ?? []
  const durSource = durQ.data?.source ?? 'local'

  const scheduleQ = useCalendarSchedule(from, to, durations, durSource, machineId ? Number(machineId) : undefined)
  const machines = useMachines().data ?? []
  const planActivities = usePlanActivities().data?.items ?? []
  const machineById = useMemo(() => new Map(machines.map(m => [m.id, m])), [machines])

  const areas = useMemo(() => {
    const fromDur = durations.map(d => d.area)
    const fromMach = machines.map(m => areaOf(m.location)).filter(a => a && a !== 'Sin área')
    return [...new Set([...fromDur, ...fromMach])].sort((a, b) => a.localeCompare(b, 'es'))
  }, [durations, machines])

  const filteredMachines = useMemo(
    () => machines.filter(m => !area || areaOf(m.location) === area),
    [machines, area],
  )

  const allMonthItems = scheduleQ.data?.items ?? []
  const items = useMemo(
    () => allMonthItems.filter(i => (!area || i.area === area) && (!frequency || i.frequency === frequency)),
    [allMonthItems, area, frequency],
  )
  const byDate = useMemo(() => indexByDate(items), [items])
  const conflicts = useMemo(() => detectConflicts(byDate, from, to), [byDate, from, to])
  const conflictDates = useMemo(() => new Set(conflicts.map(c => c.date)), [conflicts])
  const monthHasItems = [...byDate.keys()].some(k => k >= from && k <= to)

  const shift = (delta: number) => {
    const d = new Date(Date.UTC(ym.y, ym.m + delta, 1))
    setYm({ y: d.getUTCFullYear(), m: d.getUTCMonth() })
    setSelected(null)
    setOpenMachine(null)
  }

  const jumpToNext = async () => {
    setJumping(true)
    const next = await nextCalendarDate(from, durSource, machineId ? Number(machineId) : undefined)
    setJumping(false)
    if (next) {
      setYm({ y: Number(next.slice(0, 4)), m: Number(next.slice(5, 7)) - 1 })
      setSelected(next)
      setOpenMachine(null)
    }
  }

  // Selected day: activities grouped by machine
  const dayGroups = useMemo(() => {
    if (!selected) return []
    const groups = new Map<number, DayEntry[]>()
    for (const e of byDate.get(selected) ?? []) {
      groups.set(e.machine_id, [...(groups.get(e.machine_id) ?? []), e])
    }
    return [...groups.entries()]
      .map(([id, list]) => ({ id, machine: machineById.get(id), list }))
      .sort((a, b) => (a.machine?.name ?? '').localeCompare(b.machine?.name ?? '', 'es'))
  }, [selected, byDate, machineById])

  const openEditModal = (ev: ExtendedScheduleItem) => {
    setEditing(ev)
    setCreating(false)
    setFormDate(ev.scheduled_date.slice(0, 10))
    setFormFreq(ev.frequency)
    setFormManualDays(ev.manual_days != null ? String(ev.manual_days) : '')
    setFormActivity(ev.activity ?? '')
    setFormError(null)
  }

  const openCreateModal = () => {
    setEditing(null)
    setCreating(true)
    setFormMachineId(machineId || String(filteredMachines[0]?.id ?? ''))
    setFormDate(selected ?? from)
    setFormFreq('Mensual')
    setFormManualDays('')
    setFormActivity('')
    setFormError(null)
  }

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault()
    if (!formDate) { setFormError('Elige una fecha de inicio.'); return }
    const parsedManual = formManualDays.trim() ? Math.max(1, Math.min(30, Number(formManualDays))) : null
    if (formManualDays.trim() && Number.isNaN(Number(formManualDays))) {
      setFormError('Los días manuales deben ser un número válido (1 a 30).')
      return
    }
    setFormBusy(true)
    setFormError(null)
    try {
      const src = scheduleQ.data?.source ?? 'local'
      if (editing) {
        await updateScheduleEvent(
          editing.id,
          { scheduled_date: formDate, manual_days: parsedManual, activity: formActivity, frequency: formFreq },
          src,
        )
      } else {
        const mid = Number(formMachineId)
        const mach = machineById.get(mid)
        if (!mach) { setFormError('Selecciona una máquina.'); setFormBusy(false); return }
        if (!formActivity.trim()) { setFormError('Escribe la descripción de la actividad.'); setFormBusy(false); return }
        await createScheduleEvent(
          {
            machine_id: mid,
            machine_name: mach.name,
            area: areaOf(mach.location),
            scheduled_date: formDate,
            frequency: formFreq,
            manual_days: parsedManual,
            activity: formActivity.trim(),
          },
          src,
        )
      }
      await qc.invalidateQueries({ queryKey: ['calendar_schedule'] })
      setEditing(null)
      setCreating(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setFormBusy(false)
    }
  }

  const handleDeleteEvent = async () => {
    if (!editing) return
    setFormBusy(true)
    try {
      await deleteScheduleEvent(editing.id, scheduleQ.data?.source ?? 'local')
      await qc.invalidateQueries({ queryKey: ['calendar_schedule'] })
      setEditing(null)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo eliminar.')
    } finally {
      setFormBusy(false)
    }
  }

  const moveEventToNextFree = async (ev: ExtendedScheduleItem) => {
    const suggested = findNextFreeDate(ev, allMonthItems)
    await updateScheduleEvent(
      ev.id,
      {
        scheduled_date: suggested,
        manual_days: ev.manual_days ?? null,
        activity: ev.activity ?? '',
        frequency: ev.frequency,
      },
      scheduleQ.data?.source ?? 'local',
    )
    await qc.invalidateQueries({ queryKey: ['calendar_schedule'] })
    setSelected(suggested)
  }

  const getDraft = (row: AreaDuration): AreaDuration => durDrafts[row.area] ?? row
  const patchDraft = (row: AreaDuration, field: keyof Pick<AreaDuration, 'quincenal' | 'mensual' | 'trimestral' | 'semestral' | 'anual'>, value: number) => {
    const cur = getDraft(row)
    setDurDrafts(p => ({ ...p, [row.area]: { ...cur, [field]: value } }))
  }

  const handleSaveDuration = async (row: AreaDuration) => {
    const d = getDraft(row)
    setSavingDurArea(row.area)
    setDurSavedMsg(null)
    try {
      await saveMaintenanceDuration(
        row.area,
        { quincenal: d.quincenal, mensual: d.mensual, trimestral: d.trimestral, semestral: d.semestral, anual: d.anual },
        durSource,
      )
      await qc.invalidateQueries({ queryKey: ['maintenance_durations'] })
      await qc.invalidateQueries({ queryKey: ['calendar_schedule'] })
      setDurDrafts(p => {
        const next = { ...p }
        delete next[row.area]
        return next
      })
      setDurSavedMsg(`Duraciones actualizadas para ${row.area}. El calendario se recalculó automáticamente.`)
    } finally {
      setSavingDurArea(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Calendario preventivo"
        subtitle="Programación quincenal a anual. Las actividades diarias están en Checklist diario."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/checklist">
              <Button variant="secondary" icon={ClipboardCheck}>Checklist diario</Button>
            </Link>
            {isJefe && tab === 'calendario' && (
              <Button icon={CalendarPlus} onClick={openCreateModal}>Nueva tarea</Button>
            )}
          </div>
        }
      />

      {durSource === 'local' && (
        <div className="mb-4 rounded-xl bg-amber-50 ring-1 ring-amber-600/20 text-amber-900 dark:bg-amber-500/12 dark:ring-amber-400/25 dark:text-amber-200 px-4 py-2.5 text-xs">
          Modo vista previa local: las duraciones y cambios de fecha se guardan en este navegador hasta aplicar la migración SQL en Supabase.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <Segmented<CalTab>
          label="Vista de calendario"
          value={tab}
          onChange={setTab}
          options={[
            ['calendario', 'Calendario'],
            ['duraciones', isJefe ? 'Duraciones (editar)' : 'Duraciones'],
          ]}
        />
        {tab === 'calendario' && <MonthNav year={ym.y} month={ym.m} onShift={shift} />}
      </div>

      {/* ==================== TAB 1: CALENDARIO ==================== */}
      {tab === 'calendario' && (
        <>
          <div className="grid sm:grid-cols-3 gap-2.5 mb-4">
            <Select
              value={area}
              onChange={e => { setArea(e.target.value); setMachineId(''); setSelected(null) }}
              aria-label="Área"
            >
              <option value="">Todas las áreas</option>
              {areas.map(a => <option key={a} value={a}>{a}</option>)}
            </Select>
            <Select
              value={machineId}
              onChange={e => { setMachineId(e.target.value); setSelected(null) }}
              aria-label="Máquina"
            >
              <option value="">Todas las máquinas ({filteredMachines.length})</option>
              {filteredMachines.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
            <Select
              value={frequency}
              onChange={e => { setFrequency(e.target.value); setSelected(null) }}
              aria-label="Frecuencia"
            >
              <option value="">Todas las frecuencias</option>
              {FREQUENCIES.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
            </Select>
          </div>

          {/* Overlap conflict detector banner */}
          {conflicts.length > 0 && (
            <div className="mb-4 rounded-xl bg-amber-50 ring-1 ring-amber-500/30 dark:bg-amber-500/12 dark:ring-amber-400/25 p-3.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={17} className="text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-amber-950">
                    {conflicts.length} {conflicts.length === 1 ? 'cruce detectado' : 'cruces detectados'} este mes
                  </p>
                  <p className="text-xs text-amber-900/80 mt-0.5">
                    {isJefe
                      ? 'Puedes mover una actividad al siguiente día libre o ajustar las duraciones para que queden seguidas sin cruzarse.'
                      : 'Hay mantenimientos que coinciden en el mismo día (misma máquina o mayores en la misma área).'}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {conflicts.slice(0, 4).map((c, idx) => {
                      const secondEv = c.events[c.events.length - 1]
                      return (
                        <li key={`${c.date}-${c.kind}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-surface rounded-lg px-2.5 py-1.5 ring-1 ring-amber-400/25">
                          <button
                            type="button"
                            onClick={() => setSelected(c.date)}
                            className="text-left text-amber-950 hover:underline cursor-pointer"
                          >
                            <strong>{shortDate(c.date)}</strong> · {c.kind === 'same_machine'
                              ? `${machineById.get(c.machineId!)?.name ?? 'Máquina'} tiene ${c.events.length} mantenimientos`
                              : `Área ${c.area}: ${c.events.map(e => `${machineById.get(e.machine_id)?.name ?? ''} (${e.frequency})`).join(' + ')}`}
                          </button>
                          {isJefe && secondEv && (
                            <Button
                              variant="secondary"
                              className="h-7 text-xs px-2.5"
                              icon={Sparkles}
                              onClick={() => moveEventToNextFree(secondEv)}
                            >
                              Mover {machineById.get(secondEv.machine_id)?.name ?? 'tarea'} a día libre
                            </Button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              </div>
            </div>
          )}

          <div className="grid lg:grid-cols-[1fr_360px] gap-5 items-start">
            <Card>
              <div className="p-4">
                {scheduleQ.isLoading || durQ.isLoading ? (
                  <Spinner />
                ) : scheduleQ.isError ? (
                  <p className="text-sm text-red-400">No se pudo cargar el cronograma.</p>
                ) : (
                  <>
                    <MonthCalendar
                      year={ym.y}
                      month={ym.m}
                      byDate={byDate}
                      selected={selected}
                      conflictDates={conflictDates}
                      onSelect={k => { setSelected(k); setOpenMachine(null) }}
                    />
                    {!monthHasItems && (
                      <div className="text-center mt-4">
                        <p className="text-sm text-muted">No hay actividades programadas este mes.</p>
                        <Button variant="secondary" className="mt-2" onClick={jumpToNext} disabled={jumping}>
                          {jumping ? 'Buscando…' : 'Ir a la próxima actividad'}
                        </Button>
                      </div>
                    )}
                    <div className="mt-4 pt-3 border-t border-line-soft flex flex-wrap items-center justify-between gap-2">
                      <FrequencyLegend />
                      {conflicts.length > 0 && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                          <span className="w-2 h-2 rounded-full bg-amber-500" /> Día con cruce
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            </Card>

            <Card title={selected ? longDate(selected) : 'Detalle del día'}>
              {!selected ? (
                <EmptyState title="Selecciona un día" text="Verás las máquinas programadas, sus secciones y actividades." />
              ) : dayGroups.length === 0 ? (
                <EmptyState title="Sin actividades" />
              ) : (
                <ul className="divide-y divide-line-soft max-h-[72vh] overflow-y-auto">
                  {dayGroups.map(g => {
                    const freqs = [...new Set(g.list.map(e => e.frequency))].sort((a, b) => freqRank(b) - freqRank(a))
                    const done = g.list.filter(e => e.status === 'REALIZADO').length
                    const expanded = openMachine === g.id || dayGroups.length === 1
                    return (
                      <li key={g.id}>
                        <button
                          onClick={() => setOpenMachine(openMachine === g.id ? null : g.id)}
                          aria-expanded={expanded}
                          className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-subtle cursor-pointer"
                        >
                          <span className="min-w-0">
                            <span className="block font-medium truncate">{g.machine?.name ?? `Máquina ${g.id}`}</span>
                            <span className="flex flex-wrap gap-1.5 mt-1">{freqs.map(f => <FreqPill key={f} frequency={f} />)}</span>
                          </span>
                          <span className={`text-xs whitespace-nowrap ${done === g.list.length ? 'text-green-700 font-semibold' : 'text-muted'}`}>
                            {done}/{g.list.length}
                          </span>
                        </button>
                        {expanded && (
                          <div className="px-4 pb-3">
                            {g.list.map(e => (
                              <ActivityRow
                                key={`${e.id}-${e.dayNo}`}
                                entry={e}
                                source={scheduleQ.data?.source ?? 'local'}
                                planActivities={planActivities}
                                onEdit={isJefe ? openEditModal : undefined}
                              />
                            ))}
                            <div className="flex items-center gap-3 mt-2 text-xs">
                              <Link to={`/maquinas/${g.id}`} className="text-brand font-semibold hover:underline">
                                Ver hoja de vida →
                              </Link>
                              <Link to={`/actividades?maquina=${g.id}`} className="text-muted hover:text-ink font-medium">
                                Todas las secciones
                              </Link>
                            </div>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      {/* ==================== TAB 2: DURACIONES POR ÁREA ==================== */}
      {tab === 'duraciones' && (
        <Card
          title={
            <span className="flex items-center gap-2">
              <Clock size={15} className="text-brand" />
              <span>Áreas y duración de los mantenimientos (días)</span>
            </span>
          }
        >
          <div className="px-5 py-3 bg-subtle border-b border-line-soft text-xs text-ink-soft">
            {isJefe
              ? 'Edita cuántos días calendario dura cada mantenimiento por área (1 a 30 días). Al guardar, el calendario actualiza todos los bloques de esa área que no tengan duración manual fija.'
              : 'Duración de referencia en días calendario por área y temporalidad. Solo el Jefe de Mantenimiento puede editar estos valores.'}
          </div>

          {durSavedMsg && (
            <div className="mx-5 mt-4 rounded-lg bg-emerald-50 ring-1 ring-emerald-600/20 text-emerald-800 dark:bg-emerald-500/15 dark:ring-emerald-400/25 dark:text-emerald-300 px-3.5 py-2 text-xs font-medium">
              {durSavedMsg}
            </div>
          )}

          {durQ.isLoading ? (
            <Spinner />
          ) : (
            <div className="mt-2">
              <Table head={['Área', 'Categoría', 'Quincenal', 'Mensual', 'Trimestral', 'Semestral', 'Anual', ...(isJefe ? [''] : [])]}>
                {durations.map(row => {
                  const d = getDraft(row)
                  const dirty = Boolean(durDrafts[row.area])
                  const numInput = (field: 'quincenal' | 'mensual' | 'trimestral' | 'semestral' | 'anual') =>
                    isJefe ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={d[field]}
                          onChange={e => patchDraft(row, field, Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                          className="w-14 h-8 rounded-md bg-surface ring-1 ring-inset ring-line px-2 text-sm font-medium text-center focus:outline-none focus:ring-2 focus:ring-brand/60"
                          aria-label={`${row.area} ${field} días`}
                        />
                        <span className="text-xs text-muted">d</span>
                      </div>
                    ) : (
                      <span className="font-medium">{row[field]} d</span>
                    )

                  return (
                    <tr key={row.area} className={dirty ? 'bg-brand-tint/60 dark:bg-brand/12' : 'hover:bg-subtle'}>
                      <td className="font-semibold whitespace-nowrap">{row.area}</td>
                      <td className="text-muted whitespace-nowrap">{row.category}</td>
                      <td>{numInput('quincenal')}</td>
                      <td>{numInput('mensual')}</td>
                      <td>{numInput('trimestral')}</td>
                      <td>{numInput('semestral')}</td>
                      <td>{numInput('anual')}</td>
                      {isJefe && (
                        <td className="text-right whitespace-nowrap">
                          <Button
                            variant={dirty ? 'primary' : 'secondary'}
                            className="h-8 text-xs px-3"
                            disabled={!dirty || savingDurArea === row.area}
                            onClick={() => handleSaveDuration(row)}
                          >
                            {savingDurArea === row.area ? 'Guardando…' : 'Guardar'}
                          </Button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </Table>
            </div>
          )}
        </Card>
      )}

      {/* ==================== MODAL EDITAR / CREAR EVENTO (SOLO JEFE) ==================== */}
      <Modal
        open={Boolean(editing) || creating}
        title={editing ? `Editar mantenimiento · ${machineById.get(editing.machine_id)?.name ?? ''}` : 'Programar nueva tarea'}
        onClose={() => { setEditing(null); setCreating(false) }}
        footer={
          <>
            {editing && (
              <Button type="button" variant="danger" icon={Trash2} className="mr-auto" disabled={formBusy} onClick={handleDeleteEvent}>
                Eliminar
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => { setEditing(null); setCreating(false) }}>Cancelar</Button>
            <Button type="submit" form="schedule-event-form" disabled={formBusy}>
              {formBusy ? 'Guardando…' : 'Guardar'}
            </Button>
          </>
        }
      >
        <form id="schedule-event-form" onSubmit={handleSaveEvent} className="space-y-4">
          {creating && (
            <Field label="Máquina">
              <Select value={formMachineId} onChange={e => setFormMachineId(e.target.value)} required>
                <option value="">Selecciona una máquina…</option>
                {machines.map(m => <option key={m.id} value={m.id}>{m.name} ({areaOf(m.location)})</option>)}
              </Select>
            </Field>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Fecha de inicio">
              <Input type="date" value={formDate} onChange={e => setFormDate(e.target.value)} required />
            </Field>
            <Field label="Frecuencia">
              <Select value={formFreq} onChange={e => setFormFreq(e.target.value)}>
                {FREQUENCIES.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
              </Select>
            </Field>
          </div>

          <Field
            label="Duración manual (días)"
            hint="Déjalo vacío para usar automáticamente la tabla de Duraciones del área (1 a 30 días)."
          >
            <Input
              type="number"
              min={1}
              max={30}
              value={formManualDays}
              onChange={e => setFormManualDays(e.target.value)}
              placeholder="Automático según área"
            />
          </Field>

          {editing && formDate && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-subtle px-3 py-2 text-xs text-ink-soft ring-1 ring-line-soft">
              <span>
                Rango estimado: <strong>{shortDate(formDate)}</strong> →{' '}
                <strong>{shortDate(endDateOf(formDate, formManualDays ? Number(formManualDays) : editing.days))}</strong>
              </span>
              <button
                type="button"
                onClick={() => setFormDate(findNextFreeDate({ ...editing, scheduled_date: formDate, days: formManualDays ? Number(formManualDays) : editing.days }, allMonthItems))}
                className="inline-flex items-center gap-1 font-semibold text-brand hover:underline cursor-pointer"
              >
                <Sparkles size={12} /> Sugerir día sin cruces
              </button>
            </div>
          )}

          <Field label="Actividad / descripción">
            <Textarea
              value={formActivity}
              onChange={e => setFormActivity(e.target.value)}
              placeholder="Describe el mantenimiento programado…"
              className="min-h-20"
            />
          </Field>

          {formError && <p role="alert" className="text-sm text-red-400">{formError}</p>}
        </form>
      </Modal>
    </>
  )
}

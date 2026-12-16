import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ClipboardCheck, Layers, ListChecks, Pencil, Search, ShieldAlert } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useMachines } from '../lib/data'
import { ALL_FREQUENCIES, freqRank } from '../lib/calendar'
import { normMachineKey, saveActivityEdit, toggleActivityDone, usePlanActivities, type PlanActivity } from '../lib/planData'
import { FreqPill } from '../components/MonthCalendar'
import { Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Stat, Textarea } from '../components/ui'

const PAGE_STEP = 120
const DEFAULT_INTERVALS: Record<string, number> = {
  Diaria: 1,
  Quincenal: 15,
  Mensual: 30,
  Trimestral: 90,
  Semestral: 180,
  Anual: 365,
}

export function ActivitiesPage() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()

  const [area, setArea] = useState('')
  const [machineId, setMachineId] = useState(params.get('maquina') ?? '')
  const [section, setSection] = useState('')
  const [frequency, setFrequency] = useState('')
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE_STEP)
  const [busyItem, setBusyItem] = useState<number | null>(null)
  const [editing, setEditing] = useState<PlanActivity | null>(null)
  const [draft, setDraft] = useState({
    activity: '',
    section: '',
    frequency: 'Mensual',
    intervalDays: 30,
    type: '',
    responsible: '',
    condition: '',
  })
  const [saveBusy, setSaveBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedBanner, setSavedBanner] = useState(false)

  const machines = useMachines().data ?? []
  const activitiesQ = usePlanActivities()

  const machineById = useMemo(() => new Map(machines.map(m => [m.id, m])), [machines])
  const machineByKey = useMemo(() => new Map(machines.map(m => [normMachineKey(m.name), m])), [machines])

  const allActivities = useMemo(() => {
    return (activitiesQ.data?.items ?? []).map(a => {
      const m = (a.machineId ? machineById.get(a.machineId) : undefined) ?? machineByKey.get(normMachineKey(a.machine))
      return {
        ...a,
        machineId: m?.id ?? a.machineId,
        machine: m?.name ?? a.machine,
      }
    })
  }, [activitiesQ.data, machineById, machineByKey])

  const areas = useMemo(
    () => [...new Set(allActivities.map(a => a.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [allActivities],
  )

  // Machines filtered by area
  const machineOptions = useMemo(() => {
    const map = new Map<number, { id: number; name: string; area: string; count: number }>()
    for (const a of allActivities) {
      if (!a.machineId) continue
      if (area && a.area !== area) continue
      const ex = map.get(a.machineId)
      if (ex) ex.count += 1
      else map.set(a.machineId, { id: a.machineId, name: a.machine, area: a.area, count: 1 })
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [allActivities, area])

  const selectedMachineId = machineId ? Number(machineId) : null

  // Sections filtered by selected machine (or area)
  const sectionOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const a of allActivities) {
      if (area && a.area !== area) continue
      if (selectedMachineId && a.machineId !== selectedMachineId) continue
      counts.set(a.section, (counts.get(a.section) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'))
  }, [allActivities, area, selectedMachineId])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allActivities.filter(a => {
      if (area && a.area !== area) return false
      if (selectedMachineId && a.machineId !== selectedMachineId) return false
      if (section && a.section !== section) return false
      if (frequency && a.frequency !== frequency) return false
      if (q) {
        const hay = `${a.machine} ${a.section} ${a.activity} ${a.type} ${a.responsible} ${a.area}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allActivities, area, selectedMachineId, section, frequency, search])

  const stats = useMemo(() => {
    const total = filtered.length
    const done = filtered.filter(a => Boolean(a.lastDoneAt)).length
    const pct = total ? Math.round((done / total) * 100) : 0
    const sectionsCount = new Set(filtered.map(a => `${a.machineId}|${a.section}`)).size
    return { total, done, pending: total - done, pct, sectionsCount }
  }, [filtered])

  // Group visible slice by Machine -> Section
  const visibleSlice = useMemo(() => filtered.slice(0, limit), [filtered, limit])

  const grouped = useMemo(() => {
    const map = new Map<string, { machineId: number | null; machine: string; area: string; sections: Map<string, PlanActivity[]> }>()
    for (const a of visibleSlice) {
      const mk = `${a.machineId ?? a.machine}`
      let entry = map.get(mk)
      if (!entry) {
        entry = { machineId: a.machineId, machine: a.machine, area: a.area, sections: new Map() }
        map.set(mk, entry)
      }
      entry.sections.set(a.section, [...(entry.sections.get(a.section) ?? []), a])
    }
    return [...map.values()]
  }, [visibleSlice])

  const onMachineChange = (val: string) => {
    setMachineId(val)
    setSection('')
    setLimit(PAGE_STEP)
    if (val) setParams({ maquina: val }, { replace: true })
    else setParams({}, { replace: true })
  }

  const handleToggle = async (itemNo: number, currentlyDone: boolean) => {
    setBusyItem(itemNo)
    try {
      await toggleActivityDone(itemNo, !currentlyDone, profile?.full_name ?? '', activitiesQ.data?.source ?? 'local')
      await qc.invalidateQueries({ queryKey: ['plan_activities'] })
    } finally {
      setBusyItem(null)
    }
  }

  const openEdit = (a: PlanActivity) => {
    setEditing(a)
    setDraft({
      activity: a.activity,
      section: a.section,
      frequency: a.frequency,
      intervalDays: a.intervalDays,
      type: a.type,
      responsible: a.responsible,
      condition: a.condition,
    })
    setSaveError(null)
  }

  const handleSaveEdit = async () => {
    if (!editing) return
    if (!draft.activity.trim()) { setSaveError('La descripción de la actividad es obligatoria.'); return }
    if (!draft.section.trim()) { setSaveError('La sección es obligatoria.'); return }
    setSaveBusy(true)
    setSaveError(null)
    try {
      await saveActivityEdit(editing.item, draft, activitiesQ.data?.source ?? 'local')
      await qc.invalidateQueries({ queryKey: ['plan_activities'] })
      setEditing(null)
      setSavedBanner(true)
      setTimeout(() => setSavedBanner(false), 3000)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'No se pudo guardar la actividad.')
    } finally {
      setSaveBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Consulta de actividades"
        subtitle="Busca por área, máquina y sección para ver todas las actividades del plan de mantenimiento."
        actions={
          selectedMachineId && (
            <div className="flex gap-2">
              <Link to={`/checklist?maquina=${selectedMachineId}`}>
                <Button variant="secondary" icon={ClipboardCheck}>Checklist diario</Button>
              </Link>
              <Link to={`/maquinas/${selectedMachineId}`}>
                <Button variant="secondary">Ver hoja de vida →</Button>
              </Link>
            </div>
          )
        }
      />

      {/* KPIs */}
      {savedBanner && (
        <div className="mb-4 rounded-xl bg-emerald-50 ring-1 ring-emerald-600/20 text-emerald-800 dark:bg-emerald-500/15 dark:ring-emerald-400/25 dark:text-emerald-300 px-4 py-2.5 text-xs font-medium">
          Actividad actualizada correctamente.
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Stat label="Actividades encontradas" value={stats.total} note={`en ${stats.sectionsCount} secciones`} icon={ListChecks} />
        <Stat label="Realizadas" value={stats.done} note={`${stats.pct}% de avance`} icon={CheckCircle2} />
        <Stat label="Pendientes" value={stats.pending} icon={Layers} />
        <div className="bg-surface rounded-xl ring-1 ring-line shadow-card p-4 flex flex-col justify-between">
          <p className="text-[13px] text-muted font-medium">Progreso de selección</p>
          <div>
            <p className="text-[28px] font-semibold tracking-tight leading-none">{stats.pct}%</p>
            <div className="mt-2.5 h-2 rounded-full bg-subtle overflow-hidden">
              <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${stats.pct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Cascade Search & Filters: Search -> Area -> Machine -> Section -> Frequency */}
      <Card className="mb-5">
        <div className="p-4 space-y-3">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Select
              value={area}
              onChange={e => { setArea(e.target.value); onMachineChange(''); setLimit(PAGE_STEP) }}
              aria-label="Área"
            >
              <option value="">Todas las áreas ({areas.length})</option>
              {areas.map(a => <option key={a} value={a}>{a}</option>)}
            </Select>

            <Select value={machineId} onChange={e => onMachineChange(e.target.value)} aria-label="Máquina">
              <option value="">Todas las máquinas ({machineOptions.length})</option>
              {machineOptions.map(m => (
                <option key={m.id} value={m.id}>{m.name} ({m.count})</option>
              ))}
            </Select>

            <Select
              value={section}
              onChange={e => { setSection(e.target.value); setLimit(PAGE_STEP) }}
              aria-label="Sección"
            >
              <option value="">Todas las secciones ({sectionOptions.length})</option>
              {sectionOptions.map(([sec, cnt]) => (
                <option key={sec} value={sec}>{sec} ({cnt})</option>
              ))}
            </Select>

            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              <Input
                value={search}
                onChange={e => { setSearch(e.target.value); setLimit(PAGE_STEP) }}
                placeholder="Buscar máquina, sección o actividad…"
                className="pl-9"
                aria-label="Buscar actividades"
              />
            </div>
          </div>

          {/* Frequency quick filter chips */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => { setFrequency(''); setLimit(PAGE_STEP) }}
              className={`px-2.5 h-7 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                !frequency ? 'bg-brand text-brand-fg font-semibold' : 'bg-subtle text-ink-soft hover:bg-line/50'
              }`}
            >
              Todas
            </button>
            {ALL_FREQUENCIES.map(f => (
              <button
                key={f.key}
                type="button"
                onClick={() => { setFrequency(frequency === f.key ? '' : f.key); setLimit(PAGE_STEP) }}
                className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  frequency === f.key
                    ? 'bg-brand text-brand-fg font-semibold'
                    : 'bg-subtle text-ink-soft hover:bg-line/50'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ background: f.color }} />
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Results */}
      {activitiesQ.isLoading ? (
        <Spinner label="Cargando actividades por sección…" />
      ) : grouped.length === 0 ? (
        <Card><EmptyState title="Sin resultados" text="Ajusta los filtros de área, máquina, sección o búsqueda." /></Card>
      ) : (
        <div className="space-y-4">
          {grouped.map(g => (
            <Card
              key={`${g.machineId ?? g.machine}`}
              title={
                <span className="flex items-center gap-2">
                  <span>{g.machine}</span>
                  <span className="text-xs font-normal text-muted">· {g.area}</span>
                </span>
              }
              actions={
                g.machineId && (
                  <div className="flex items-center gap-3 text-xs">
                    <Link to={`/checklist?maquina=${g.machineId}`} className="text-muted hover:text-ink font-medium">
                      Checklist diario
                    </Link>
                    <Link to={`/maquinas/${g.machineId}`} className="text-brand font-semibold hover:underline">
                      Hoja de vida →
                    </Link>
                  </div>
                )
              }
            >
              <div className="divide-y divide-line">
                {[...g.sections.entries()].map(([secName, secItems]) => (
                  <div key={secName}>
                    <div className="px-5 py-2 bg-subtle border-b border-line-soft flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-brand">{secName}</span>
                      <span className="text-xs text-muted">{secItems.length} {secItems.length === 1 ? 'actividad' : 'actividades'}</span>
                    </div>
                    <ul className="divide-y divide-line-soft">
                      {secItems
                        .slice()
                        .sort((a, b) => freqRank(a.frequency) - freqRank(b.frequency))
                        .map(a => {
                          const done = Boolean(a.lastDoneAt)
                          const isLoto = a.condition.toLowerCase().includes('loto') || a.condition.toLowerCase().includes('parada')
                          return (
                            <li key={a.item} className={`px-5 py-3 flex items-start gap-3 ${busyItem === a.item ? 'opacity-60' : ''}`}>
                              <input
                                type="checkbox"
                                checked={done}
                                disabled={busyItem === a.item}
                                onChange={() => handleToggle(a.item, done)}
                                className="mt-1 w-4 h-4 accent-[var(--color-brand)] cursor-pointer shrink-0"
                                aria-label={`Marcar realizada: ${a.activity}`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <p className={`text-sm whitespace-pre-line ${done ? 'line-through text-muted' : 'text-ink'}`}>
                                    {a.activity}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => openEdit(a)}
                                    title="Editar actividad"
                                    aria-label={`Editar actividad: ${a.activity}`}
                                    className="w-7 h-7 rounded-md grid place-items-center text-muted hover:text-brand hover:bg-brand-tint shrink-0 cursor-pointer transition-colors"
                                  >
                                    <Pencil size={14} />
                                  </button>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                  <FreqPill frequency={a.frequency} />
                                  <span className="text-xs text-muted">{a.type}</span>
                                  <span className="text-xs text-muted">· {a.responsible}</span>
                                  <span className="text-xs text-muted">· cada {a.intervalDays} d</span>
                                  {isLoto && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 ring-amber-600/20 dark:text-amber-300 dark:bg-amber-500/15 dark:ring-amber-400/25 ring-1 px-1.5 py-0.5 rounded">
                                      <ShieldAlert size={11} /> Parada (LOTO)
                                    </span>
                                  )}
                                  {a.doneBy && <span className="text-xs text-emerald-700 dark:text-emerald-400">· Hecho por {a.doneBy}</span>}
                                </div>
                              </div>
                            </li>
                          )
                        })}
                    </ul>
                  </div>
                ))}
              </div>
            </Card>
          ))}

          {filtered.length > limit && (
            <div className="text-center pt-2">
              <Button variant="secondary" onClick={() => setLimit(l => l + PAGE_STEP)}>
                Mostrar más ({filtered.length - limit} restantes)
              </Button>
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        title={editing ? `Editar actividad #${editing.item} · ${editing.machine}` : ''}
        onClose={() => !saveBusy && setEditing(null)}
        wide
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saveBusy}>Cancelar</Button>
            <Button onClick={handleSaveEdit} disabled={saveBusy}>{saveBusy ? 'Guardando…' : 'Guardar cambios'}</Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="Descripción de la actividad">
            <Textarea
              value={draft.activity}
              onChange={e => setDraft(d => ({ ...d, activity: e.target.value }))}
              rows={3}
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Sección">
              <Input value={draft.section} onChange={e => setDraft(d => ({ ...d, section: e.target.value }))} />
            </Field>
            <Field label="Tipo">
              <Input value={draft.type} onChange={e => setDraft(d => ({ ...d, type: e.target.value }))} placeholder="Mecánica, Eléctrica, Lubricación…" />
            </Field>
            <Field label="Frecuencia">
              <Select
                value={draft.frequency}
                onChange={e => {
                  const f = e.target.value
                  setDraft(d => ({ ...d, frequency: f, intervalDays: DEFAULT_INTERVALS[f] ?? d.intervalDays }))
                }}
              >
                {ALL_FREQUENCIES.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
              </Select>
            </Field>
            <Field label="Intervalo (días)">
              <Input
                type="number"
                min={1}
                max={730}
                value={draft.intervalDays}
                onChange={e => setDraft(d => ({ ...d, intervalDays: Number(e.target.value) || 1 }))}
              />
            </Field>
            <Field label="Responsable">
              <Input value={draft.responsible} onChange={e => setDraft(d => ({ ...d, responsible: e.target.value }))} />
            </Field>
            <Field label="Condición">
              <Input value={draft.condition} onChange={e => setDraft(d => ({ ...d, condition: e.target.value }))} placeholder="Parada (LOTO) / En marcha" />
            </Field>
          </div>
          {saveError && (
            <p role="alert" className="text-sm text-red-700 bg-red-50 ring-1 ring-red-600/20 dark:text-red-300 dark:bg-red-500/15 dark:ring-red-400/25 rounded-lg px-3 py-2">
              {saveError}
            </p>
          )}
        </div>
      </Modal>
    </>
  )
}

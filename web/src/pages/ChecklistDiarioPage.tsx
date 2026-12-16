import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, CheckCircle2, ClipboardCheck, MessageSquare, Search, X } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useMachines } from '../lib/data'
import {
  normMachineKey, upsertDailyCheck, useDailyChecklistLogs, usePlanActivities,
  type DailyCheckLog, type DailyStatus, type PlanActivity,
} from '../lib/planData'
import { bogotaParts } from '../lib/time'
import { Button, Card, EmptyState, Input, PageHeader, Pill, Segmented, Select, Spinner, Stat } from '../components/ui'

export function ChecklistDiarioPage() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const today = bogotaParts().date

  const [logDate, setLogDate] = useState(today)
  const [shift, setShift] = useState<1 | 2 | 3>(1)
  const [area, setArea] = useState('')
  const [machineId, setMachineId] = useState(params.get('maquina') ?? '')
  const [section, setSection] = useState('')
  const [search, setSearch] = useState('')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [openNoteFor, setOpenNoteFor] = useState<number | null>(null)
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({})

  const machines = useMachines().data ?? []
  const activitiesQ = usePlanActivities()
  const logsQ = useDailyChecklistLogs(logDate, machineId ? Number(machineId) : undefined)

  const machineById = useMemo(() => new Map(machines.map(m => [m.id, m])), [machines])
  const machineByKey = useMemo(() => new Map(machines.map(m => [normMachineKey(m.name), m])), [machines])

  // Only Diaria items belong to Checklist Diario (888 items across 44 machines)
  const dailyItems = useMemo(() => {
    const items = activitiesQ.data?.items ?? []
    return items
      .filter(a => a.frequency === 'Diaria')
      .map(a => {
        const m = (a.machineId ? machineById.get(a.machineId) : undefined) ?? machineByKey.get(normMachineKey(a.machine))
        return {
          ...a,
          machineId: m?.id ?? a.machineId,
          machine: m?.name ?? a.machine,
        }
      })
      .filter(a => a.machineId != null)
  }, [activitiesQ.data, machineById, machineByKey])

  const areas = useMemo(
    () => [...new Set(dailyItems.map(a => a.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [dailyItems],
  )

  // Machines that have daily items, filtered by area
  const machineList = useMemo(() => {
    const map = new Map<number, { id: number; name: string; code: string; area: string; count: number }>()
    for (const a of dailyItems) {
      if (!a.machineId) continue
      if (area && a.area !== area) continue
      const existing = map.get(a.machineId)
      if (existing) existing.count += 1
      else {
        const m = machineById.get(a.machineId)
        map.set(a.machineId, { id: a.machineId, name: m?.name ?? a.machine, code: m?.code ?? '', area: a.area, count: 1 })
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [dailyItems, area, machineById])

  // Map logs for the active shift
  const logMap = useMemo(() => {
    const m = new Map<string, DailyCheckLog>()
    for (const l of logsQ.data?.logs ?? []) {
      if (l.shift === shift) m.set(`${l.machine_id}|${l.item_no}`, l)
    }
    return m
  }, [logsQ.data, shift])

  const selectedMachineId = machineId ? Number(machineId) : null
  const selectedMachine = selectedMachineId ? machineById.get(selectedMachineId) : null

  const selectMachine = (idStr: string) => {
    setMachineId(idStr)
    setSection('')
    setOpenNoteFor(null)
    if (idStr) setParams({ maquina: idStr }, { replace: true })
    else setParams({}, { replace: true })
  }

  // Items for selected machine
  const machineDailyItems = useMemo(() => {
    if (!selectedMachineId) return []
    return dailyItems.filter(a => a.machineId === selectedMachineId)
  }, [dailyItems, selectedMachineId])

  const sectionsForMachine = useMemo(
    () => [...new Set(machineDailyItems.map(a => a.section))].sort((a, b) => a.localeCompare(b, 'es')),
    [machineDailyItems],
  )

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return machineDailyItems.filter(
      a =>
        (!section || a.section === section) &&
        (!q || a.activity.toLowerCase().includes(q) || a.section.toLowerCase().includes(q) || a.type.toLowerCase().includes(q)),
    )
  }, [machineDailyItems, section, search])

  const groupedBySection = useMemo(() => {
    const map = new Map<string, PlanActivity[]>()
    for (const a of visibleItems) {
      map.set(a.section, [...(map.get(a.section) ?? []), a])
    }
    return [...map.entries()]
  }, [visibleItems])

  // Summary stats (for selected machine, or across filtered machines when none selected)
  const stats = useMemo(() => {
    const scope = selectedMachineId
      ? machineDailyItems
      : dailyItems.filter(a => !area || a.area === area)
    let ok = 0
    let nok = 0
    for (const a of scope) {
      const st = logMap.get(`${a.machineId}|${a.item}`)?.status
      if (st === 'OK') ok += 1
      else if (st === 'NOK') nok += 1
    }
    const total = scope.length
    const pending = total - ok - nok
    const pct = total ? Math.round(((ok + nok) / total) * 100) : 0
    return { total, ok, nok, pending, pct }
  }, [selectedMachineId, machineDailyItems, dailyItems, area, logMap])

  const setCheck = async (item: PlanActivity, nextStatus: DailyStatus, customNotes?: string) => {
    if (!item.machineId) return
    const key = `${item.machineId}|${item.item}`
    const current = logMap.get(key)
    const finalStatus: DailyStatus = current?.status === nextStatus && customNotes === undefined ? 'PENDIENTE' : nextStatus
    const finalNotes = customNotes !== undefined ? customNotes : (noteDrafts[item.item] ?? current?.notes ?? '')
    setBusyKey(key)
    try {
      await upsertDailyCheck(
        {
          logDate,
          machineId: item.machineId,
          itemNo: item.item,
          shift,
          status: finalStatus,
          notes: finalNotes,
          userName: profile?.full_name ?? '',
        },
        logsQ.data?.source ?? 'local',
      )
      await qc.invalidateQueries({ queryKey: ['daily_checklist_logs', logDate] })
      if (finalStatus === 'NOK') setOpenNoteFor(item.item)
    } finally {
      setBusyKey(null)
    }
  }

  const markVisibleOk = async () => {
    const pending = visibleItems.filter(a => {
      const st = logMap.get(`${a.machineId}|${a.item}`)?.status
      return !st || st === 'PENDIENTE'
    })
    if (pending.length === 0) return
    setBusyKey('batch')
    try {
      const src = logsQ.data?.source ?? 'local'
      for (const a of pending) {
        if (!a.machineId) continue
        await upsertDailyCheck(
          { logDate, machineId: a.machineId, itemNo: a.item, shift, status: 'OK', notes: '', userName: profile?.full_name ?? '' },
          src,
        )
      }
      await qc.invalidateQueries({ queryKey: ['daily_checklist_logs', logDate] })
    } finally {
      setBusyKey(null)
    }
  }

  const filteredMachineCards = useMemo(() => {
    const q = search.trim().toLowerCase()
    return machineList.filter(m => !q || m.name.toLowerCase().includes(q) || m.area.toLowerCase().includes(q) || m.code.toLowerCase().includes(q))
  }, [machineList, search])

  return (
    <>
      <PageHeader
        title="Checklist diario"
        subtitle="Inspección diaria separada del calendario, filtrada por máquina y sección."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={logDate}
              onChange={e => setLogDate(e.target.value)}
              className="w-[152px] h-9 text-[13px]"
              aria-label="Fecha del checklist"
            />
            <Segmented<1 | 2 | 3>
              label="Turno"
              value={shift}
              onChange={setShift}
              options={[[1, 'Turno 1'], [2, 'Turno 2'], [3, 'Turno 3']]}
            />
          </div>
        }
      />

      {logsQ.data?.source === 'local' && (
        <div className="mb-4 rounded-xl bg-amber-50 ring-1 ring-amber-600/20 text-amber-900 dark:bg-amber-500/12 dark:ring-amber-400/25 dark:text-amber-200 px-4 py-2.5 text-xs">
          Modo local activo: los chequeos diarios se guardan en este navegador hasta ejecutar la migración SQL en Supabase.
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Stat label={selectedMachine ? `Ítems · ${selectedMachine.name}` : 'Total ítems diarios'} value={stats.total} icon={ClipboardCheck} />
        <Stat label="Conformes (OK)" value={stats.ok} note={`${stats.pct}% revisado`} icon={CheckCircle2} />
        <Stat label="Alertas (NOK)" value={stats.nok} tone={stats.nok > 0 ? 'danger' : 'default'} icon={AlertTriangle} />
        <Stat label="Pendientes" value={stats.pending} note={`Turno ${shift} · ${logDate}`} />
      </div>

      {/* Filters */}
      <div className={`grid gap-2.5 mb-5 ${selectedMachineId ? 'sm:grid-cols-[180px_220px_220px_1fr]' : 'sm:grid-cols-[200px_240px_1fr]'}`}>
        <Select
          value={area}
          onChange={e => { setArea(e.target.value); selectMachine('') }}
          aria-label="Área"
        >
          <option value="">Todas las áreas</option>
          {areas.map(a => <option key={a} value={a}>{a}</option>)}
        </Select>

        <Select
          value={machineId}
          onChange={e => selectMachine(e.target.value)}
          aria-label="Máquina"
        >
          <option value="">Seleccionar máquina…</option>
          {machineList.map(m => (
            <option key={m.id} value={m.id}>{m.name} ({m.count})</option>
          ))}
        </Select>

        {selectedMachineId && (
          <Select value={section} onChange={e => setSection(e.target.value)} aria-label="Sección">
            <option value="">Todas las secciones ({sectionsForMachine.length})</option>
            {sectionsForMachine.map(s => <option key={s} value={s}>{s}</option>)}
          </Select>
        )}

        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={selectedMachineId ? 'Filtrar actividad o sección…' : 'Buscar máquina…'}
            className="pl-9"
            aria-label="Buscar"
          />
        </div>
      </div>

      {activitiesQ.isLoading ? (
        <Spinner label="Cargando checklist diario…" />
      ) : !selectedMachineId ? (
        /* PANEL POR MÁQUINA — elige una máquina para realizar su checklist */
        <Card title={`Panel por máquina (${filteredMachineCards.length}) — selecciona una máquina para llenar el checklist`}>
          {filteredMachineCards.length === 0 ? (
            <EmptyState title="Sin máquinas" text="Ninguna máquina coincide con el filtro." />
          ) : (
            <div className="p-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredMachineCards.map(m => {
                const itemsForM = dailyItems.filter(a => a.machineId === m.id)
                let mOk = 0
                let mNok = 0
                for (const a of itemsForM) {
                  const st = logMap.get(`${m.id}|${a.item}`)?.status
                  if (st === 'OK') mOk += 1
                  else if (st === 'NOK') mNok += 1
                }
                const done = mOk + mNok
                const pct = m.count ? Math.round((done / m.count) * 100) : 0
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectMachine(String(m.id))}
                    className="text-left rounded-xl bg-surface ring-1 ring-line p-3.5 hover:ring-brand/50 hover:shadow-raised transition-all cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">{m.name}</p>
                        <p className="text-xs text-muted">{m.area}</p>
                      </div>
                      {mNok > 0 ? (
                        <Pill tone="red">{mNok} NOK</Pill>
                      ) : done === m.count && m.count > 0 ? (
                        <Pill tone="green">Completo</Pill>
                      ) : (
                        <span className="text-xs font-medium text-muted whitespace-nowrap">{done}/{m.count}</span>
                      )}
                    </div>
                    <div className="mt-3 h-1.5 rounded-full bg-subtle overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${mNok > 0 ? 'bg-red-500' : 'bg-brand'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </Card>
      ) : (
        /* CHECKLIST DE LA MÁQUINA SELECCIONADA */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface rounded-xl ring-1 ring-line px-4 py-3">
            <div className="flex items-center gap-3 flex-wrap">
              <Button variant="secondary" className="h-8" onClick={() => selectMachine('')}>
                ← Todas las máquinas
              </Button>
              <div>
                <p className="font-semibold text-sm">{selectedMachine?.name}</p>
                <p className="text-xs text-muted">
                  {stats.ok} OK · {stats.nok} NOK · {stats.pending} pendientes ({stats.pct}%)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {stats.pending > 0 && (
                <Button variant="secondary" className="h-8" icon={Check} disabled={busyKey === 'batch'} onClick={markVisibleOk}>
                  {busyKey === 'batch' ? 'Guardando…' : 'Marcar pendientes OK'}
                </Button>
              )}
              {selectedMachine && (
                <Link to={`/maquinas/${selectedMachine.id}`}>
                  <Button variant="ghost" className="h-8">Ver hoja de vida →</Button>
                </Link>
              )}
            </div>
          </div>

          {groupedBySection.length === 0 ? (
            <Card><EmptyState title="Sin ítems diarios" text="Ninguna actividad coincide con el filtro." /></Card>
          ) : (
            groupedBySection.map(([secTitle, secItems]) => {
              const secDone = secItems.filter(a => {
                const st = logMap.get(`${a.machineId}|${a.item}`)?.status
                return st === 'OK' || st === 'NOK'
              }).length
              return (
                <Card
                  key={secTitle}
                  title={secTitle}
                  actions={<span className="text-xs font-medium text-muted">{secDone}/{secItems.length}</span>}
                >
                  <ul className="divide-y divide-line-soft">
                    {secItems.map(item => {
                      const key = `${item.machineId}|${item.item}`
                      const log = logMap.get(key)
                      const status: DailyStatus = log?.status ?? 'PENDIENTE'
                      const isBusy = busyKey === key
                      const showNote = openNoteFor === item.item || Boolean(log?.notes)
                      const draftVal = noteDrafts[item.item] ?? log?.notes ?? ''

                      return (
                        <li key={item.item} className={`px-4 py-3 ${status === 'NOK' ? 'bg-red-500/10' : ''} ${isBusy ? 'opacity-60' : ''}`}>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <p className={`text-sm ${status === 'OK' ? 'text-muted line-through' : 'text-ink'}`}>
                                {item.activity}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted">
                                <span className="px-1.5 py-0.5 rounded bg-subtle ring-1 ring-line text-ink-soft font-medium">{item.type}</span>
                                <span>{item.responsible}</span>
                                <span>· {item.condition}</span>
                                {log?.checked_by && <span>· Revisó: {log.checked_by}</span>}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setCheck(item, 'OK')}
                                className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-xs font-semibold cursor-pointer transition-colors ring-1 ring-inset ${
                                  status === 'OK'
                                    ? 'bg-emerald-600 text-white ring-emerald-600'
                                    : 'bg-surface text-ink-soft ring-line hover:bg-emerald-500/15 hover:text-emerald-300 hover:ring-emerald-400/35'
                                }`}
                              >
                                <Check size={14} /> OK
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setCheck(item, 'NOK')}
                                className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-xs font-semibold cursor-pointer transition-colors ring-1 ring-inset ${
                                  status === 'NOK'
                                    ? 'bg-red-600 text-white ring-red-600'
                                    : 'bg-surface text-ink-soft ring-line hover:bg-red-500/15 hover:text-red-300 hover:ring-red-400/35'
                                }`}
                              >
                                <X size={14} /> NOK
                              </button>
                              <button
                                type="button"
                                title="Observación"
                                onClick={() => setOpenNoteFor(openNoteFor === item.item ? null : item.item)}
                                className={`w-8 h-8 rounded-lg grid place-items-center cursor-pointer ring-1 ring-inset ${
                                  log?.notes ? 'bg-brand-tint text-brand ring-brand/20' : 'bg-surface text-muted ring-line hover:text-ink'
                                }`}
                              >
                                <MessageSquare size={14} />
                              </button>
                            </div>
                          </div>

                          {showNote && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <Input
                                value={draftVal}
                                onChange={e => setNoteDrafts(p => ({ ...p, [item.item]: e.target.value }))}
                                placeholder="Observaciones / hallazgos…"
                                className="flex-1 min-w-[200px] h-8 text-xs"
                              />
                              <Button
                                variant="secondary"
                                className="h-8 text-xs px-3"
                                disabled={isBusy}
                                onClick={() => setCheck(item, status === 'PENDIENTE' ? 'NOK' : status, draftVal)}
                              >
                                Guardar nota
                              </Button>
                              {status === 'NOK' && selectedMachine && (
                                <Link to={`/reportar/${encodeURIComponent(selectedMachine.code)}`}>
                                  <Button variant="danger" className="h-8 text-xs px-3">Reportar falla →</Button>
                                </Link>
                              )}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )
            })
          )}
        </div>
      )}
    </>
  )
}

import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Pencil, ShieldAlert } from 'lucide-react'
import { endDateOf, shortDate, type DayEntry } from '../lib/calendar'
import { setCalendarStatus, type DataSource, type PlanActivity } from '../lib/planData'
import { FreqPill } from './MonthCalendar'

/** One scheduled calendar event with status checkbox, optional section activities breakdown, and Jefe edit action. */
export function ActivityRow({
  entry,
  source = 'local',
  planActivities,
  onEdit,
}: {
  entry: DayEntry
  source?: DataSource
  planActivities?: PlanActivity[]
  onEdit?: (entry: DayEntry) => void
}) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const done = entry.status === 'REALIZADO'

  const matchingBySection = useMemo(() => {
    if (!planActivities || planActivities.length === 0) return []
    const matched = planActivities.filter(
      a => a.machineId === entry.machine_id && a.frequency === entry.frequency,
    )
    const map = new Map<string, PlanActivity[]>()
    for (const a of matched) {
      map.set(a.section, [...(map.get(a.section) ?? []), a])
    }
    return [...map.entries()]
  }, [planActivities, entry.machine_id, entry.frequency])

  const totalSubActivities = useMemo(
    () => matchingBySection.reduce((s, [, list]) => s + list.length, 0),
    [matchingBySection],
  )

  const toggle = async () => {
    setBusy(true)
    setError(false)
    try {
      await setCalendarStatus(entry.id, !done, source)
      await qc.invalidateQueries({ queryKey: ['calendar_schedule'] })
      await qc.invalidateQueries({ queryKey: ['schedule'] })
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  const endDate = endDateOf(entry.scheduled_date, entry.daysTotal)

  return (
    <div className={`py-2.5 border-b border-line-soft last:border-0 ${busy ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-2.5">
        <input
          type="checkbox"
          checked={done}
          onChange={toggle}
          disabled={busy}
          className="mt-1 w-4 h-4 accent-[var(--color-brand)] cursor-pointer shrink-0"
          aria-label={`Marcar como realizada: ${entry.activity ?? ''}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className={`block text-sm whitespace-pre-line ${done ? 'line-through text-muted' : 'text-ink'}`}>
              {entry.activity || 'Actividad sin descripción'}
            </span>
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(entry)}
                title="Editar fecha o duración (solo Jefe)"
                className="w-7 h-7 rounded-md grid place-items-center text-muted hover:text-brand hover:bg-brand-tint shrink-0 cursor-pointer"
              >
                <Pencil size={13} />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <FreqPill frequency={entry.frequency} />
            {entry.daysTotal > 1 ? (
              <span className="text-xs text-muted">
                Día {entry.dayNo} de {entry.daysTotal} ({shortDate(entry.scheduled_date)} – {shortDate(endDate)})
              </span>
            ) : (
              <span className="text-xs text-muted">1 día</span>
            )}
            {entry.manual_days != null && (
              <span className="px-1.5 py-0.5 rounded bg-brand-tint text-brand text-[10px] font-semibold">Manual</span>
            )}
            {error && <span className="text-xs text-red-700">No se pudo guardar</span>}
          </div>

          {totalSubActivities > 0 && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setShowDetails(s => !s)}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline cursor-pointer"
              >
                {showDetails ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {showDetails ? 'Ocultar' : 'Ver'} actividades por sección ({totalSubActivities})
              </button>

              {showDetails && (
                <div className="mt-2 rounded-lg bg-subtle ring-1 ring-line-soft divide-y divide-line-soft max-h-64 overflow-y-auto">
                  {matchingBySection.map(([secName, list]) => (
                    <div key={secName} className="p-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand mb-1">{secName}</p>
                      <ul className="space-y-1">
                        {list.map(a => {
                          const isLoto = a.condition.toLowerCase().includes('loto') || a.condition.toLowerCase().includes('parada')
                          return (
                            <li key={a.item} className="text-xs text-ink-soft leading-snug flex items-start gap-1.5">
                              <span className="text-muted">•</span>
                              <span className="flex-1">
                                {a.activity}
                                <span className="text-[11px] text-muted"> ({a.responsible})</span>
                                {isLoto && (
                                  <span className="inline-flex items-center gap-0.5 ml-1 text-[10px] font-medium text-amber-800">
                                    <ShieldAlert size={10} /> LOTO
                                  </span>
                                )}
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

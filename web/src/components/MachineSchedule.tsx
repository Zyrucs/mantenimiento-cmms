import { useMemo, useState } from 'react'
import { indexByDate, longDate, monthRange } from '../lib/calendar'
import {
  nextCalendarDate, useCalendarSchedule, useMaintenanceDurations, usePlanActivities,
} from '../lib/planData'
import { bogotaParts } from '../lib/time'
import { ActivityRow } from './ActivityRow'
import { FrequencyLegend, MonthCalendar, MonthNav } from './MonthCalendar'
import { Button, Card, Spinner } from './ui'

/** Preventive schedule for one machine (used on the machine page; excludes daily checklist). */
export function MachineSchedule({ machineId }: { machineId: number }) {
  const today = bogotaParts().date
  const [ym, setYm] = useState(() => ({ y: Math.max(2027, Number(today.slice(0, 4))), m: Number(today.slice(0, 4)) >= 2027 ? Number(today.slice(5, 7)) - 1 : 0 }))
  const [selected, setSelected] = useState<string | null>(null)
  const { from, to } = monthRange(ym.y, ym.m)

  const durQ = useMaintenanceDurations()
  const durations = durQ.data?.items ?? []
  const durSource = durQ.data?.source ?? 'local'

  const q = useCalendarSchedule(from, to, durations, durSource, machineId)
  const planActivities = usePlanActivities().data?.items ?? []

  const byDate = useMemo(() => indexByDate(q.data?.items ?? []), [q.data])
  const hasItems = [...byDate.keys()].some(k => k >= from && k <= to)

  const shift = (d: number) => {
    const x = new Date(Date.UTC(ym.y, ym.m + d, 1))
    setYm({ y: x.getUTCFullYear(), m: x.getUTCMonth() })
    setSelected(null)
  }
  const jump = async () => {
    const next = await nextCalendarDate(from, durSource, machineId)
    if (next) {
      setYm({ y: Number(next.slice(0, 4)), m: Number(next.slice(5, 7)) - 1 })
      setSelected(next)
    }
  }

  return (
    <Card title="Mantenimiento programado (sin diarias)" actions={<MonthNav year={ym.y} month={ym.m} onShift={shift} />}>
      <div className="p-4">
        {q.isLoading || durQ.isLoading ? <Spinner /> : (
          <>
            <MonthCalendar year={ym.y} month={ym.m} byDate={byDate} selected={selected} onSelect={setSelected} countLabel="" />
            {!hasItems && (
              <div className="text-center mt-4">
                <p className="text-sm text-muted">Sin actividades periódicas este mes.</p>
                <Button variant="secondary" className="mt-2" onClick={jump}>Ir a la próxima actividad</Button>
              </div>
            )}
            <div className="mt-4 pt-3 border-t border-line-soft"><FrequencyLegend /></div>
            {selected && (
              <div className="mt-4 pt-3 border-t border-line-soft">
                <p className="text-sm font-semibold mb-1">{longDate(selected)}</p>
                {(byDate.get(selected) ?? []).map(e => (
                  <ActivityRow
                    key={`${e.id}-${e.dayNo}`}
                    entry={e}
                    source={q.data?.source ?? 'local'}
                    planActivities={planActivities}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  )
}

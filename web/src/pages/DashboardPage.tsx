import { useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { isOpen, useCategories, useMachines, useOrders } from '../lib/data'
import { useDashboardSchedule, usePlanActivities } from '../lib/planData'
import { MONTHS } from '../lib/calendar'
import { bogotaParts } from '../lib/time'
import {
  BarList, ChartCard, ColumnChart, DonutChart, StackedMonthlyChart, useCountUp,
  type Datum, type DonutSlice, type SeriesDef, type StackedMonthDatum,
} from '../components/charts'
import { ClipboardList, Clock, OctagonAlert, Wrench } from 'lucide-react'
import { Card, PageHeader, Pill, Segmented, Spinner, Stat } from '../components/ui'

const PERIODS = [
  { key: 30, label: '30 días' },
  { key: 90, label: '90 días' },
  { key: 365, label: '12 meses' },
] as const

const FREQ_SERIES: SeriesDef[] = [
  { key: 'Diaria', label: 'Diaria', color: '#8fb3c2' },
  { key: 'Quincenal', label: 'Quincenal', color: '#5bd0de' },
  { key: 'Mensual', label: 'Mensual', color: '#24b0c4' },
  { key: 'Trimestral', label: 'Trimestral', color: '#118e8b' },
  { key: 'Semestral', label: 'Semestral', color: '#166884' },
  { key: 'Anual', label: 'Anual', color: '#1d4d73' },
]

const nonNeg = (v: number | string | null | undefined) => Math.max(0, Number(v) || 0)
const fmtMin = (min: number) => min >= 120 ? `${(min / 60).toLocaleString('es-CO', { maximumFractionDigits: 1 })} h` : `${Math.round(min)} min`

export function DashboardPage() {
  const ordersQ = useOrders()
  const machines = useMachines().data ?? []
  const categories = useCategories().data ?? []
  const activities = usePlanActivities().data?.items ?? []
  const scheduleEvents = useDashboardSchedule().data ?? []
  const [days, setDays] = useState<number>(90)

  const orders = ordersQ.data ?? []
  const since = Date.now() - days * 86_400_000
  const inPeriod = useMemo(() => orders.filter(o => new Date(o.reported_at).getTime() >= since), [orders, since])
  const finished = inPeriod.filter(o => !isOpen(o))

  const openCount = orders.filter(isOpen).length
  const stopped = machines.filter(m => m.status === 'PARADA').length
  const mttr = finished.length ? finished.reduce((s, o) => s + nonNeg(o.repair_minutes), 0) / finished.length : 0
  const downtime = finished.reduce((s, o) => s + nonNeg(o.downtime_minutes), 0)

  // Smooth count-up numbers for KPI cards
  const openAnim = Math.round(useCountUp(openCount, 650))
  const stoppedAnim = Math.round(useCountUp(stopped, 650))
  const mttrAnim = useCountUp(mttr, 780)
  const downtimeAnim = useCountUp(downtime, 820)

  // Preventive workload by month & frequency (dominant scheduled year, e.g. 2027)
  const { targetYear, stackedMonths, outsideCount } = useMemo(() => {
    const yearCounts = new Map<string, number>()
    for (const e of scheduleEvents) {
      const y = String(e.scheduled_date ?? '').slice(0, 4)
      if (/^\d{4}$/.test(y)) yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1)
    }
    let bestYear = '2027'
    let bestCount = -1
    for (const [y, c] of yearCounts) {
      if (c > bestCount) { bestYear = y; bestCount = c }
    }

    const buckets: StackedMonthDatum[] = MONTHS.map((m, idx) => ({
      key: `${bestYear}-${String(idx + 1).padStart(2, '0')}`,
      label: m,
      values: Object.fromEntries(FREQ_SERIES.map(s => [s.key, 0])),
      total: 0,
    }))

    let outside = 0
    for (const e of scheduleEvents) {
      const ds = String(e.scheduled_date ?? '')
      if (!ds.startsWith(`${bestYear}-`)) {
        outside++
        continue
      }
      const mi = Number(ds.slice(5, 7)) - 1
      if (mi < 0 || mi > 11) { outside++; continue }
      const fk = FREQ_SERIES.some(s => s.key === e.frequency) ? e.frequency : 'Mensual'
      buckets[mi].values[fk] = (buckets[mi].values[fk] ?? 0) + 1
      buckets[mi].total++
    }
    return { targetYear: bestYear, stackedMonths: buckets, outsideCount: outside }
  }, [scheduleEvents])

  // Donut breakdown of all preventive activities by frequency
  const freqSlices: DonutSlice[] = useMemo(() => {
    const counts = new Map<string, number>()
    for (const a of activities) {
      counts.set(a.frequency, (counts.get(a.frequency) ?? 0) + 1)
    }
    return FREQ_SERIES.map(s => ({
      key: s.key,
      label: s.label,
      value: counts.get(s.key) ?? 0,
      color: s.color,
    }))
  }, [activities])

  // Orders per month, last 12 months (Colombia time).
  const monthly: Datum[] = useMemo(() => {
    const now = bogotaParts().date
    let y = Number(now.slice(0, 4)), m = Number(now.slice(5, 7)) - 1
    const buckets: Datum[] = []
    for (let i = 0; i < 12; i++) {
      buckets.unshift({ key: `${y}-${String(m + 1).padStart(2, '0')}`, label: `${MONTHS[m]} ${y}`, value: 0 })
      m--; if (m < 0) { m = 11; y-- }
    }
    for (const o of orders) {
      const k = bogotaParts(new Date(o.reported_at)).date.slice(0, 7)
      const b = buckets.find(x => x.key === k)
      if (b) b.value++
    }
    return buckets
  }, [orders])

  const byType: Datum[] = useMemo(() => {
    const counts = new Map<string, number>()
    for (const o of inPeriod) counts.set(o.failure_type ?? 'NO_SABE', (counts.get(o.failure_type ?? 'NO_SABE') ?? 0) + 1)
    return [...counts.entries()]
      .map(([code, value]) => ({ key: code, label: categories.find(c => c.code === code)?.name ?? code, value }))
      .sort((a, b) => b.value - a.value)
  }, [inPeriod, categories])

  const topMachines: Datum[] = useMemo(() => {
    const counts = new Map<number, { n: number; min: number }>()
    for (const o of inPeriod) {
      const c = counts.get(o.machine_id) ?? { n: 0, min: 0 }
      c.n++; c.min += nonNeg(o.downtime_minutes)
      counts.set(o.machine_id, c)
    }
    return [...counts.entries()]
      .map(([id, c]) => ({
        key: String(id), label: machines.find(m => m.id === id)?.name ?? `Máquina ${id}`,
        value: c.n, href: `/maquinas/${id}`, hint: `paro ${fmtMin(c.min)}`,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
  }, [inPeriod, machines])

  if (ordersQ.isLoading) return <Spinner />
  if (ordersQ.isError) return <Card><p className="p-5 text-sm text-red-400">No se pudieron cargar los datos.</p></Card>

  const delay = (ms: number) => ({ '--sm-delay': `${ms}ms` }) as CSSProperties

  return (
    <>
      <div className="sm-card-in" style={delay(0)}>
        <PageHeader
          title="Dashboard"
          subtitle="Estado de la planta, plan preventivo y fallas registradas."
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <Pill tone={stopped ? 'red' : 'green'}>
                {stopped ? `${stopped} máquina${stopped > 1 ? 's' : ''} parada${stopped > 1 ? 's' : ''}` : 'Planta operativa'}
              </Pill>
              <Segmented label="Periodo" value={days} onChange={setDays}
                options={PERIODS.map(p => [p.key, p.label] as const)} />
            </div>
          }
        />
      </div>

      {/* KPI cards with staggered fly-in & hover lift */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Link to="/ordenes" className="block rounded-xl sm-card-in hover:-translate-y-0.5 hover:shadow-raised transition-all duration-200" style={delay(60)}>
          <Stat icon={ClipboardList} label="Órdenes abiertas" value={openAnim} note="ahora" />
        </Link>
        <div className="sm-card-in hover:-translate-y-0.5 transition-transform duration-200" style={delay(120)}>
          <Stat icon={OctagonAlert} label="Máquinas paradas" value={stoppedAnim} tone={stopped ? 'danger' : 'default'} note={`de ${machines.length} máquinas`} />
        </div>
        <div className="sm-card-in hover:-translate-y-0.5 transition-transform duration-200" style={delay(180)}>
          <Stat icon={Wrench} label="Tiempo medio de reparación" value={finished.length ? fmtMin(mttrAnim) : '—'} note={`${finished.length} órdenes cerradas`} />
        </div>
        <div className="sm-card-in hover:-translate-y-0.5 transition-transform duration-200" style={delay(240)}>
          <Stat icon={Clock} label="Tiempo de paro" value={fmtMin(downtimeAnim)} note={`${inPeriod.length} fallas reportadas`} />
        </div>
      </div>

      {/* Preventive plan analytics: Stacked monthly load + Frequency donut */}
      <div className="grid lg:grid-cols-12 gap-4 mb-5">
        <div className="lg:col-span-7 sm-card-in" style={delay(300)}>
          <StackedMonthlyChart
            title="Carga programada por mes"
            subtitle={`Actividades programadas en ${targetYear}, por frecuencia.`}
            series={FREQ_SERIES}
            data={stackedMonths}
            footnote={outsideCount > 0 ? `${outsideCount} ${outsideCount === 1 ? 'evento tiene' : 'eventos tienen'} fecha fuera de ${targetYear}.` : undefined}
          />
        </div>
        <div className="lg:col-span-5 sm-card-in" style={delay(380)}>
          <DonutChart
            title="Por frecuencia"
            subtitle="Reparto de las actividades."
            unitLabel="actividades"
            slices={freqSlices}
          />
        </div>
      </div>

      {/* Corrective maintenance charts */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="lg:col-span-2 sm-card-in" style={delay(450)}>
          <ChartCard title="Órdenes por mes" subtitle="Últimos 12 meses" data={monthly} unit="órdenes">
            <ColumnChart data={monthly} unit="órdenes" />
          </ChartCard>
        </div>
        <div className="sm-card-in" style={delay(520)}>
          <ChartCard title="Fallas por tipo" subtitle={`Últimos ${PERIODS.find(p => p.key === days)?.label}`} data={byType} unit="fallas">
            <BarList data={byType} unit="fallas" />
          </ChartCard>
        </div>
        <div className="sm-card-in" style={delay(590)}>
          <ChartCard title="Máquinas con más fallas" subtitle="Toca una máquina para ver su historial" data={topMachines} unit="fallas">
            <BarList data={topMachines} unit="fallas" />
          </ChartCard>
        </div>
      </div>
    </>
  )
}

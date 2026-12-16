import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

/*
 * Small, dependency-free charts for the dashboard. Single series only, so no legend;
 * the card title names what is plotted. Bars: <=24px thick, 4px rounded data-end,
 * square at the baseline, 2px gap between neighbours; hairline gridlines; text in ink
 * tokens; hover/focus tooltip on every bar; a table view for every chart.
 */

export interface Datum { key: string; label: string; value: number; href?: string; hint?: string }

const fmt = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 1 })

export function ChartCard({ title, subtitle, data, unit, children }: {
  title: string; subtitle?: string; data: Datum[]; unit: string; children: ReactNode
}) {
  const [table, setTable] = useState(false)
  return (
    <section className="bg-surface rounded-xl ring-1 ring-line shadow-card">
      <header className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
        </div>
        <button onClick={() => setTable(t => !t)} className="text-xs text-brand font-semibold hover:underline cursor-pointer whitespace-nowrap">
          {table ? 'Ver gráfica' : 'Ver tabla'}
        </button>
      </header>
      <div className="px-4 pb-4">
        {data.length === 0 ? (
          <p className="text-sm text-muted py-8 text-center">Sin datos en este periodo.</p>
        ) : table ? (
          <table className="w-full text-sm">
            <tbody>
              {data.map(d => (
                <tr key={d.key} className="border-b border-line-soft last:border-0">
                  <td className="py-1.5">{d.label}</td>
                  <td className="py-1.5 text-right tabular-nums">{fmt(d.value)} {unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : children}
      </div>
    </section>
  )
}

/** Smooth ease-out count-up hook for KPI numbers and donut totals. */
export function useCountUp(target: number, duration = 760) {
  const [val, setVal] = useState(0)
  useEffect(() => {
    if (!Number.isFinite(target) || target === 0) { setVal(0); return }
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) { setVal(target); return }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - (1 - t) ** 3
      setVal(target * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return val
}

/** Horizontal bars, sorted by the caller. Value at the bar tip. */
export function BarList({ data, unit }: { data: Datum[]; unit: string }) {
  const max = Math.max(...data.map(d => d.value), 1)
  return (
    <ul className="space-y-2.5" role="list">
      {data.map((d, idx) => {
        const pct = (d.value / max) * 100
        const row = (
          <>
            <span className="block text-[13px] text-ink-soft truncate mb-1">{d.label}</span>
            <span className="flex items-center gap-2">
              <span className="flex-1 h-[18px]">
                <span className="block h-full rounded-r-[4px] sm-bar-grow"
                  style={{
                    width: `max(${pct}%, 3px)`,
                    background: 'linear-gradient(90deg, var(--sm-chart-from), var(--sm-chart-to))',
                    '--sm-delay': `${180 + idx * 55}ms`,
                  } as CSSProperties} />
              </span>
              <span className="text-[13px] font-semibold tabular-nums w-14 text-right">{fmt(d.value)}</span>
            </span>
          </>
        )
        const tip = `${d.label}: ${fmt(d.value)} ${unit}${d.hint ? ` · ${d.hint}` : ''}`
        return (
          <li key={d.key} title={tip}>
            {d.href
              ? <Link to={d.href} aria-label={tip} className="block rounded-md -mx-1 px-1 py-0.5 hover:bg-subtle">{row}</Link>
              : <div aria-label={tip} tabIndex={0} className="rounded-md focus-visible:bg-subtle">{row}</div>}
          </li>
        )
      })}
    </ul>
  )
}

/** Vertical columns over time with a hover/focus tooltip. */
export function ColumnChart({ data, unit, height = 180 }: { data: Datum[]; unit: string; height?: number }) {
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(...data.map(d => d.value), 1)
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)

  return (
    <div className="relative mt-4" onMouseLeave={() => setActive(null)}>
      <div className="flex gap-2">
        {/* Y axis */}
        <div className="relative w-6 shrink-0 text-[11px] text-faint tabular-nums" style={{ height }}>
          {ticks.map(t => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (t / top) * 100}%` }}>{t}</span>
          ))}
        </div>
        <div className="flex-1 min-w-0">
          <div className="relative" style={{ height }}>
            {ticks.map(t => (
              <div key={t} className="absolute inset-x-0 h-px bg-grid" style={{ top: `${100 - (t / top) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex items-end gap-[2px]">
              {data.map((d, i) => (
                <button
                  key={d.key} type="button"
                  className="flex-1 h-full flex items-end justify-center cursor-default focus-visible:outline-none group"
                  onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                  aria-label={`${d.label}: ${fmt(d.value)} ${unit}`}
                >
                  <span
                    className={`block w-full max-w-6 rounded-t-[4px] sm-bar-rise transition-opacity ${active !== null && active !== i ? 'opacity-35' : ''} group-focus-visible:ring-2 group-focus-visible:ring-brand group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-surface`}
                    style={{
                      height: d.value ? `max(${(d.value / top) * 100}%, 3px)` : 0,
                      background: 'linear-gradient(0deg, var(--sm-chart-from), var(--sm-chart-to))',
                      '--sm-delay': `${140 + i * 45}ms`,
                    } as CSSProperties}
                  />
                </button>
              ))}
            </div>
            {active !== null && (
              <div
                className="absolute -top-2 -translate-x-1/2 -translate-y-full pointer-events-none bg-sidebar text-white ring-1 ring-white/15 text-xs rounded-md px-2.5 py-1 whitespace-nowrap shadow-pop"
                style={{ left: `${((active + 0.5) / data.length) * 100}%` }}
              >
                {data[active].label}: <b>{fmt(data[active].value)}</b> {unit}
              </div>
            )}
          </div>
          <div className="flex gap-[2px] mt-1.5">
            {data.map((d, i) => (
              <span key={d.key} className={`flex-1 text-center text-[11px] ${i === active ? 'text-ink font-semibold' : 'text-faint'}`}>
                {d.label.slice(0, 3)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function niceStep(max: number) {
  const raw = max / 4
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1)))
  const n = raw / pow
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow
}

/* ==================== Stacked Monthly Chart ==================== */

export interface SeriesDef {
  key: string
  label: string
  color: string
}

export interface StackedMonthDatum {
  key: string
  label: string
  values: Record<string, number>
  total: number
}

export function StackedMonthlyChart({
  title,
  subtitle,
  series,
  data,
  footnote,
  height = 220,
}: {
  title: string
  subtitle?: string
  series: SeriesDef[]
  data: StackedMonthDatum[]
  footnote?: string
  height?: number
}) {
  const [activeMonth, setActiveMonth] = useState<number | null>(null)
  const [activeSeries, setActiveSeries] = useState<string | null>(null)

  const max = Math.max(...data.map(d => d.total), 1)
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)

  return (
    <section className="bg-surface rounded-xl ring-1 ring-line shadow-card p-5 flex flex-col justify-between h-full">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
        {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
      </div>

      <div className="relative mt-5" onMouseLeave={() => setActiveMonth(null)}>
        <div className="flex gap-2.5">
          {/* Y axis */}
          <div className="relative w-8 shrink-0 text-[11px] text-faint tabular-nums" style={{ height }}>
            {ticks.map(t => (
              <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (t / top) * 100}%` }}>
                {t.toLocaleString('es-CO')}
              </span>
            ))}
          </div>

          <div className="flex-1 min-w-0">
            <div className="relative" style={{ height }}>
              {ticks.map(t => (
                <div key={t} className="absolute inset-x-0 h-px bg-grid" style={{ top: `${100 - (t / top) * 100}%` }} />
              ))}

              <div className="absolute inset-0 flex items-end gap-1.5 sm:gap-2">
                {data.map((d, i) => {
                  const totalPct = d.total > 0 ? (d.total / top) * 100 : 0
                  const nonZero = series.filter(s => (d.values[s.key] ?? 0) > 0)
                  const isDimmed = activeMonth !== null && activeMonth !== i
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onMouseEnter={() => setActiveMonth(i)}
                      onFocus={() => setActiveMonth(i)}
                      onBlur={() => setActiveMonth(null)}
                      aria-label={`${d.label}: ${d.total.toLocaleString('es-CO')} actividades`}
                      className="flex-1 h-full flex items-end justify-center cursor-pointer focus-visible:outline-none group"
                    >
                      <div
                        className={`w-full max-w-9 flex flex-col-reverse overflow-hidden rounded-t-[5px] sm-bar-rise transition-all duration-200 ${isDimmed ? 'opacity-35' : 'group-hover:brightness-110'}`}
                        style={{
                          height: d.total ? `max(${totalPct}%, 4px)` : 0,
                          '--sm-delay': `${180 + i * 50}ms`,
                        } as CSSProperties}
                      >
                        {nonZero.map(s => {
                          const v = d.values[s.key] ?? 0
                          const segPct = (v / d.total) * 100
                          const seriesDim = activeSeries !== null && activeSeries !== s.key
                          return (
                            <span
                              key={s.key}
                              className={`block w-full transition-opacity duration-200 ${seriesDim ? 'opacity-20' : ''}`}
                              style={{ height: `${segPct}%`, backgroundColor: s.color }}
                            />
                          )
                        })}
                      </div>
                    </button>
                  )
                })}
              </div>

              {activeMonth !== null && data[activeMonth] && (
                <div
                  className="absolute -top-2 -translate-x-1/2 -translate-y-full pointer-events-none z-20 bg-sidebar text-white ring-1 ring-white/15 text-xs rounded-lg px-3 py-2 shadow-pop min-w-[155px]"
                  style={{ left: `${Math.min(84, Math.max(16, ((activeMonth + 0.5) / data.length) * 100))}%` }}
                >
                  <div className="flex items-center justify-between gap-3 font-semibold border-b border-white/15 pb-1 mb-1">
                    <span>{data[activeMonth].label}</span>
                    <span className="tabular-nums">{data[activeMonth].total.toLocaleString('es-CO')}</span>
                  </div>
                  <div className="space-y-0.5">
                    {series.slice().reverse().map(s => {
                      const v = data[activeMonth].values[s.key] ?? 0
                      if (!v) return null
                      return (
                        <div key={s.key} className="flex items-center justify-between gap-3 text-[11px] text-white/85">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                            {s.label}
                          </span>
                          <span className="tabular-nums font-medium">{v.toLocaleString('es-CO')}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-1.5 sm:gap-2 mt-2">
              {data.map((d, i) => (
                <span key={d.key} className={`flex-1 text-center text-[11px] transition-colors ${i === activeMonth ? 'text-ink font-semibold' : 'text-muted'}`}>
                  {d.label.slice(0, 3)}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-line-soft space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {series.map(s => {
            const isSel = activeSeries === s.key
            return (
              <button
                key={s.key}
                type="button"
                onMouseEnter={() => setActiveSeries(s.key)}
                onMouseLeave={() => setActiveSeries(null)}
                onClick={() => setActiveSeries(prev => prev === s.key ? null : s.key)}
                className={`inline-flex items-center gap-1.5 text-xs cursor-pointer transition-opacity ${
                  activeSeries && !isSel ? 'opacity-40' : 'text-ink-soft hover:text-ink'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
              </button>
            )
          })}
        </div>
        {footnote && <p className="text-xs text-muted">{footnote}</p>}
      </div>
    </section>
  )
}

/* ==================== Interactive Donut Chart ==================== */

export interface DonutSlice {
  key: string
  label: string
  value: number
  color: string
}

export function DonutChart({
  title,
  subtitle,
  unitLabel = 'actividades',
  slices,
}: {
  title: string
  subtitle?: string
  unitLabel?: string
  slices: DonutSlice[]
}) {
  const [hovered, setHovered] = useState<string | null>(null)
  const total = slices.reduce((s, d) => s + d.value, 0)
  const animatedTotal = useCountUp(total, 820)

  const radius = 64
  const strokeWidth = 22
  const circumference = 2 * Math.PI * radius
  const gap = 3.5

  let offset = 0
  const arcs = slices
    .filter(s => s.value > 0)
    .map(s => {
      const frac = total > 0 ? s.value / total : 0
      const len = Math.max(0, frac * circumference - gap)
      const start = offset
      offset += frac * circumference
      return { ...s, frac, len, start }
    })

  const activeSlice = hovered ? slices.find(s => s.key === hovered) ?? null : null
  const centerValue = activeSlice
    ? activeSlice.value.toLocaleString('es-CO')
    : Math.round(animatedTotal).toLocaleString('es-CO')
  const centerLabel = activeSlice
    ? `${activeSlice.label} · ${((activeSlice.value / Math.max(total, 1)) * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`
    : unitLabel

  return (
    <section className="bg-surface rounded-xl ring-1 ring-line shadow-card p-5 flex flex-col justify-between h-full">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
        {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
      </div>

      <div className="my-4 flex items-center justify-center">
        <div className="relative w-[176px] h-[176px] sm-donut-pop">
          <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90 overflow-visible" role="img" aria-label={`${title}: ${total} ${unitLabel}`}>
            {arcs.map(a => {
              const isActive = hovered === a.key
              const isDim = hovered !== null && !isActive
              return (
                <circle
                  key={a.key}
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${a.len} ${circumference - a.len}`}
                  strokeDashoffset={-a.start}
                  strokeLinecap="butt"
                  className="transition-all duration-200 cursor-pointer"
                  style={{ opacity: isDim ? 0.35 : 1 }}
                  onMouseEnter={() => setHovered(a.key)}
                  onMouseLeave={() => setHovered(null)}
                />
              )
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
            <span className="text-[26px] font-bold tracking-tight tabular-nums leading-none text-ink">
              {centerValue}
            </span>
            <span className="text-xs text-muted mt-1 leading-tight">{centerLabel}</span>
          </div>
        </div>
      </div>

      <ul className="space-y-1.5" role="list">
        {slices.map(s => {
          const pct = total > 0 ? (s.value / total) * 100 : 0
          const isActive = hovered === s.key
          const isDim = hovered !== null && !isActive
          return (
            <li
              key={s.key}
              onMouseEnter={() => setHovered(s.key)}
              onMouseLeave={() => setHovered(null)}
              className={`flex items-center justify-between gap-2 px-2 py-1 -mx-2 rounded-md text-[13px] cursor-pointer transition-all ${
                isActive ? 'bg-subtle font-medium' : ''
              } ${isDim ? 'opacity-45' : ''}`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="truncate text-ink-soft">{s.label}</span>
              </span>
              <span className="tabular-nums whitespace-nowrap">
                <b className="font-semibold text-ink">{s.value.toLocaleString('es-CO')}</b>
                <span className="text-muted"> · {pct.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %</span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

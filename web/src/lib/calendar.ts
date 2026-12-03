import type { ExtendedScheduleItem } from './planData'

// Calendar frequencies ONLY (Diaria/Inspección now live in Checklist Diario).
export const FREQUENCIES = [
  { key: 'Quincenal', label: 'Quincenal', color: '#2563eb' },
  { key: 'Mensual', label: 'Mensual', color: '#ca8a04' },
  { key: 'Trimestral', label: 'Trimestral', color: '#ea580c' },
  { key: 'Semestral', label: 'Semestral', color: '#dc2626' },
  { key: 'Anual', label: 'Anual', color: '#9333ea' },
]

export const ALL_FREQUENCIES = [
  { key: 'Diaria', label: 'Diaria', color: '#16a34a' },
  ...FREQUENCIES,
]

export const MAJOR_FREQUENCIES = new Set(['Trimestral', 'Semestral', 'Anual'])

export const freqMeta = (k: string) =>
  ALL_FREQUENCIES.find(f => f.key === k) ?? { key: k, label: k, color: '#78716c' }
export const freqRank = (k: string) => ALL_FREQUENCIES.findIndex(f => f.key === k)

export const MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

export const dateKey = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

export function addDays(key: string, n: number) {
  const dt = new Date(`${key}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + n)
  return dt.toISOString().slice(0, 10)
}

export function endDateOf(start: string, days: number | null | undefined) {
  const n = Math.max(1, Number(days) || 1)
  return addDays(start.slice(0, 10), n - 1)
}

export function longDate(key: string) {
  const [y, m, d] = key.split('-').map(Number)
  return `${d} de ${MONTHS[m - 1].toLowerCase()} de ${y}`
}

export function shortDate(key: string) {
  const [y, m, d] = key.split('-').map(Number)
  return `${d} ${MONTHS[m - 1].slice(0, 3).toLowerCase()} ${y}`
}

export function monthRange(y: number, m: number) {
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return { from: dateKey(y, m, 1), to: dateKey(y, m, last) }
}

export interface DayEntry extends ExtendedScheduleItem {
  dayNo: number
  daysTotal: number
}

/** Expand multi-day activities into one entry per day, indexed by date. */
export function indexByDate(items: ExtendedScheduleItem[]) {
  const byDate = new Map<string, DayEntry[]>()
  for (const it of items) {
    const n = Math.max(1, Number(it.days) || 1)
    for (let i = 0; i < n; i++) {
      const k = addDays(it.scheduled_date.slice(0, 10), i)
      const list = byDate.get(k) ?? []
      list.push({ ...it, dayNo: i + 1, daysTotal: n })
      byDate.set(k, list)
    }
  }
  return byDate
}

export interface OverlapConflict {
  date: string
  kind: 'same_machine' | 'same_area_major'
  area: string
  machineId?: number
  events: DayEntry[]
}

/**
 * Detect scheduling conflicts within [from, to]:
 * 1. Same machine with >1 activity on the same day.
 * 2. Same area with >1 major maintenance (Trimestral/Semestral/Anual) on the same day.
 */
export function detectConflicts(byDate: Map<string, DayEntry[]>, from: string, to: string): OverlapConflict[] {
  const conflicts: OverlapConflict[] = []
  for (const [date, entries] of byDate.entries()) {
    if (date < from || date > to || entries.length < 2) continue

    // Check same-machine overlaps
    const byMachine = new Map<number, DayEntry[]>()
    for (const e of entries) {
      byMachine.set(e.machine_id, [...(byMachine.get(e.machine_id) ?? []), e])
    }
    for (const [machineId, list] of byMachine) {
      if (list.length > 1) {
        conflicts.push({
          date,
          kind: 'same_machine',
          area: list[0].area ?? '',
          machineId,
          events: list,
        })
      }
    }

    // Check same-area major overlaps (Trimestral, Semestral, Anual)
    const byAreaMajor = new Map<string, DayEntry[]>()
    for (const e of entries) {
      if (MAJOR_FREQUENCIES.has(e.frequency) && e.area) {
        byAreaMajor.set(e.area, [...(byAreaMajor.get(e.area) ?? []), e])
      }
    }
    for (const [area, list] of byAreaMajor) {
      const distinctMachines = new Set(list.map(e => e.machine_id))
      if (distinctMachines.size > 1) {
        conflicts.push({
          date,
          kind: 'same_area_major',
          area,
          events: list,
        })
      }
    }
  }
  return conflicts.sort((a, b) => a.date.localeCompare(b.date))
}

/** Find the earliest start date on or after `event.scheduled_date` where `event` has no overlap. */
export function findNextFreeDate(event: ExtendedScheduleItem, allItems: ExtendedScheduleItem[]): string {
  const dur = Math.max(1, Number(event.days) || 1)
  const isMajor = MAJOR_FREQUENCIES.has(event.frequency)
  const blocked = new Set<string>()
  for (const other of allItems) {
    if (other.id === event.id) continue
    const blocksMachine = other.machine_id === event.machine_id
    const blocksAreaMajor = isMajor && MAJOR_FREQUENCIES.has(other.frequency) && other.area === event.area
    if (!blocksMachine && !blocksAreaMajor) continue
    const n = Math.max(1, Number(other.days) || 1)
    for (let i = 0; i < n; i++) {
      blocked.add(addDays(other.scheduled_date.slice(0, 10), i))
    }
  }

  let candidate = addDays(event.scheduled_date.slice(0, 10), 1)
  for (let tries = 0; tries < 90; tries++) {
    let ok = true
    for (let i = 0; i < dur; i++) {
      if (blocked.has(addDays(candidate, i))) {
        ok = false
        break
      }
    }
    if (ok) return candidate
    candidate = addDays(candidate, 1)
  }
  return candidate
}

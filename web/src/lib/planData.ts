import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { ScheduleItem } from './data'

/* ==================== Types ==================== */

export interface KvPair {
  label: string
  value: string
}

export interface HojaVidaComponent {
  name: string
  quantity: string
  specs: KvPair[]
  notes: string[]
}

export interface HojaVidaSection {
  title: string
  components: HojaVidaComponent[]
}

export interface HojaVida {
  machineId: number | null
  machineCode: string
  machineName: string
  key: string
  category: string
  docCode: string
  title: string
  photo: string
  brand: string
  model: string
  serial: string
  year: string
  voltage: string
  description: string
  datosEquipo: KvPair[]
  especificacionesGenerales: KvPair[]
  secciones: HojaVidaSection[]
}

export type ActivityFrequency = 'Diaria' | 'Quincenal' | 'Mensual' | 'Trimestral' | 'Semestral' | 'Anual'

export interface PlanActivity {
  item: number
  machineId: number | null
  machine: string
  area: string
  category: string
  section: string
  frequency: ActivityFrequency | string
  activity: string
  type: string
  responsible: string
  condition: string
  intervalDays: number
  lastDoneAt?: string | null
  doneBy?: string | null
}

export type DailyStatus = 'OK' | 'NOK' | 'PENDIENTE'

export interface DailyCheckLog {
  log_date: string
  machine_id: number
  item_no: number
  shift: 1 | 2 | 3
  status: DailyStatus
  notes: string
  checked_by: string
  updated_at?: string
}

export interface AreaDuration {
  area: string
  category: string
  quincenal: number
  mensual: number
  trimestral: number
  semestral: number
  anual: number
  machineCount?: number
}

export interface ExtendedScheduleItem extends ScheduleItem {
  manual_days?: number | null
  machine_name?: string
}

export type DataSource = 'supabase' | 'local'

/* ==================== Helpers ==================== */

export function normMachineKey(name: string | null | undefined) {
  return String(name ?? '').trim().replace(/[.\s]+$/, '').replace(/\s+/g, ' ').toUpperCase()
}

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: string; message?: string; status?: number }
  const msg = (e.message ?? '').toLowerCase()
  return (
    e.code === 'PGRST205' ||
    e.code === '42P01' ||
    e.code === '42883' ||
    e.code === 'PGRST202' ||
    e.status === 404 ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('could not find the function')
  )
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJsonStorage(key: string, val: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(val))
  } catch {
    // ignore quota errors
  }
}

/* ==================== LocalStorage keys (preview fallback) ==================== */
const LS_ACT_DONE = 'sistmaint_activity_done_v1'
const LS_ACT_EDITS = 'sistmaint_activity_edits_v1'
const LS_DAILY_LOGS = 'sistmaint_daily_logs_v1'
const LS_DURATIONS = 'sistmaint_durations_v1'
const LS_SCHEDULE_PATCH = 'sistmaint_schedule_patch_v1'

interface SchedulePatchStore {
  updated: Record<number, Partial<ExtendedScheduleItem>>
  created: ExtendedScheduleItem[]
  deleted: number[]
}

/* ==================== 1. Hojas de Vida (from HOJAS DE VIDA GILPA.xlsx) ==================== */

export function useHojasVida() {
  return useQuery({
    queryKey: ['hojas_vida'],
    queryFn: async (): Promise<HojaVida[]> => {
      const res = await fetch('/data/hojas_vida.json')
      if (!res.ok) throw new Error('No se pudieron cargar las hojas de vida.')
      return res.json()
    },
    staleTime: Infinity,
  })
}

export function useHojaVida(machineId?: number, machineName?: string) {
  const q = useHojasVida()
  const hv = q.data?.find(
    h => (machineId != null && h.machineId === machineId) || (machineName && h.key === normMachineKey(machineName)),
  ) ?? null
  return { ...q, data: hv }
}

/* ==================== 2. Actividades por Máquina y Sección ==================== */

export interface ActivityEditPatch {
  section?: string
  frequency?: ActivityFrequency | string
  activity?: string
  type?: string
  responsible?: string
  condition?: string
  intervalDays?: number
}

async function fetchStaticActivities(): Promise<PlanActivity[]> {
  const res = await fetch('/data/plan_actividades.json')
  if (!res.ok) throw new Error('No se pudo cargar el catálogo de actividades.')
  const list = (await res.json()) as PlanActivity[]
  const doneMap = readJsonStorage<Record<number, { at: string; by: string }>>(LS_ACT_DONE, {})
  const editMap = readJsonStorage<Record<number, ActivityEditPatch>>(LS_ACT_EDITS, {})
  return list.map(a => {
    const d = doneMap[a.item]
    const e = editMap[a.item]
    return {
      ...a,
      ...(e ?? {}),
      ...(d ? { lastDoneAt: d.at, doneBy: d.by } : {}),
    }
  })
}

export function usePlanActivities() {
  return useQuery({
    queryKey: ['plan_activities'],
    queryFn: async (): Promise<{ items: PlanActivity[]; source: DataSource }> => {
      try {
        const rows: PlanActivity[] = []
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await supabase
            .from('maintenance_activities')
            .select('item_no, machine_id, area, section, frequency, activity, activity_type, responsible, condition, interval_days, last_done_at, done_by')
            .order('item_no')
            .range(offset, offset + 999)
          if (error) {
            if (isMissingTableError(error)) {
              return { items: await fetchStaticActivities(), source: 'local' }
            }
            throw error
          }
          for (const r of data ?? []) {
            rows.push({
              item: r.item_no,
              machineId: r.machine_id,
              machine: '',
              area: r.area,
              category: r.area,
              section: r.section,
              frequency: r.frequency,
              activity: r.activity,
              type: r.activity_type,
              responsible: r.responsible,
              condition: r.condition,
              intervalDays: r.interval_days,
              lastDoneAt: r.last_done_at,
              doneBy: r.done_by,
            })
          }
          if (!data || data.length < 1000) break
        }
        if (rows.length > 0) return { items: rows, source: 'supabase' }
      } catch (err) {
        if (!isMissingTableError(err)) {
          // fall back cleanly if offline/unmigrated
        }
      }
      return { items: await fetchStaticActivities(), source: 'local' }
    },
    staleTime: 60_000,
  })
}

export async function toggleActivityDone(itemNo: number, done: boolean, userName: string, source: DataSource) {
  if (source === 'supabase') {
    const { error } = await supabase.rpc('toggle_activity_done', { p_item_no: itemNo, p_done: done })
    if (!error) return
    if (!isMissingTableError(error)) throw new Error(error.message)
  }
  const map = readJsonStorage<Record<number, { at: string; by: string }>>(LS_ACT_DONE, {})
  if (done) map[itemNo] = { at: new Date().toISOString(), by: userName }
  else delete map[itemNo]
  writeJsonStorage(LS_ACT_DONE, map)
}

export async function saveActivityEdit(itemNo: number, patch: ActivityEditPatch, source: DataSource) {
  const clean: ActivityEditPatch = {
    section: patch.section?.trim(),
    frequency: patch.frequency,
    activity: patch.activity?.trim(),
    type: patch.type?.trim(),
    responsible: patch.responsible?.trim(),
    condition: patch.condition?.trim(),
    intervalDays: patch.intervalDays != null ? Math.max(1, Math.round(patch.intervalDays) || 1) : undefined,
  }
  if (source === 'supabase') {
    const { error } = await supabase
      .from('maintenance_activities')
      .update({
        section: clean.section,
        frequency: clean.frequency,
        activity: clean.activity,
        activity_type: clean.type,
        responsible: clean.responsible,
        condition: clean.condition,
        interval_days: clean.intervalDays,
      })
      .eq('item_no', itemNo)
    if (!error) return
    if (!isMissingTableError(error)) throw new Error(error.message)
  }
  const map = readJsonStorage<Record<number, ActivityEditPatch>>(LS_ACT_EDITS, {})
  map[itemNo] = { ...(map[itemNo] ?? {}), ...clean }
  writeJsonStorage(LS_ACT_EDITS, map)
}

/** Loads all scheduled preventive events for dashboard analytics (full year + out-of-year count). */
export function useDashboardSchedule() {
  return useQuery({
    queryKey: ['dashboard_schedule_all'],
    queryFn: async (): Promise<ExtendedScheduleItem[]> => {
      try {
        const rows: ExtendedScheduleItem[] = []
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await supabase
            .from('maintenance_schedule')
            .select('id, machine_id, scheduled_date, frequency, area, days, manual_days, activity, status')
            .order('scheduled_date')
            .range(offset, offset + 999)
          if (error) {
            if (isMissingTableError(error)) break
            throw error
          }
          rows.push(...((data ?? []) as ExtendedScheduleItem[]))
          if (!data || data.length < 1000) break
        }
        if (rows.length > 0) return rows
      } catch {
        // fall back to static JSON + local edits
      }
      const base = await fetchCalendarioBase()
      const patch = readJsonStorage<SchedulePatchStore>(LS_SCHEDULE_PATCH, { updated: {}, created: [], deleted: [] })
      const deletedSet = new Set(patch.deleted)
      return [...base.events, ...patch.created]
        .filter(e => !deletedSet.has(e.id))
        .map(e => ({ ...e, ...(patch.updated[e.id] ?? {}) }))
    },
    staleTime: 60_000,
  })
}

/* ==================== 3. Checklist Diario ==================== */

export function useDailyChecklistLogs(logDate: string, machineId?: number) {
  return useQuery({
    queryKey: ['daily_checklist_logs', logDate, machineId ?? 'all'],
    queryFn: async (): Promise<{ logs: DailyCheckLog[]; source: DataSource }> => {
      try {
        let q = supabase
          .from('daily_checklist_logs')
          .select('log_date, machine_id, item_no, shift, status, notes, checked_by, updated_at')
          .eq('log_date', logDate)
        if (machineId) q = q.eq('machine_id', machineId)
        const { data, error } = await q.limit(5000)
        if (!error) return { logs: (data ?? []) as DailyCheckLog[], source: 'supabase' }
        if (!isMissingTableError(error)) throw error
      } catch {
        // fallback to localStorage
      }
      const all = readJsonStorage<Record<string, DailyCheckLog>>(LS_DAILY_LOGS, {})
      const logs = Object.values(all).filter(
        l => l.log_date === logDate && (!machineId || l.machine_id === machineId),
      )
      return { logs, source: 'local' }
    },
    staleTime: 15_000,
  })
}

export async function upsertDailyCheck(
  params: {
    logDate: string
    machineId: number
    itemNo: number
    shift: 1 | 2 | 3
    status: DailyStatus
    notes: string
    userName: string
  },
  source: DataSource,
) {
  if (source === 'supabase') {
    const { error } = await supabase.rpc('upsert_daily_check', {
      p_log_date: params.logDate,
      p_machine_id: params.machineId,
      p_item_no: params.itemNo,
      p_shift: params.shift,
      p_status: params.status,
      p_notes: params.notes,
    })
    if (!error) return
    if (!isMissingTableError(error)) throw new Error(error.message)
  }
  const all = readJsonStorage<Record<string, DailyCheckLog>>(LS_DAILY_LOGS, {})
  const key = `${params.logDate}|${params.machineId}|${params.itemNo}|${params.shift}`
  all[key] = {
    log_date: params.logDate,
    machine_id: params.machineId,
    item_no: params.itemNo,
    shift: params.shift,
    status: params.status,
    notes: params.notes.trim(),
    checked_by: params.userName,
    updated_at: new Date().toISOString(),
  }
  writeJsonStorage(LS_DAILY_LOGS, all)
}

/* ==================== 4. Duraciones editables por Área ==================== */

interface CalendarioBaseJson {
  durations: AreaDuration[]
  events: ExtendedScheduleItem[]
}

let _calBasePromise: Promise<CalendarioBaseJson> | null = null
function fetchCalendarioBase(): Promise<CalendarioBaseJson> {
  if (!_calBasePromise) {
    _calBasePromise = fetch('/data/calendario_base.json').then(r => {
      if (!r.ok) throw new Error('No se pudo cargar el calendario base.')
      return r.json()
    })
  }
  return _calBasePromise
}

export function useMaintenanceDurations() {
  return useQuery({
    queryKey: ['maintenance_durations'],
    queryFn: async (): Promise<{ items: AreaDuration[]; source: DataSource }> => {
      try {
        const { data, error } = await supabase
          .from('maintenance_durations')
          .select('area, category, quincenal_days, mensual_days, trimestral_days, semestral_days, anual_days')
          .order('area')
        if (!error && data && data.length > 0) {
          return {
            source: 'supabase',
            items: data.map(r => ({
              area: r.area,
              category: r.category,
              quincenal: r.quincenal_days,
              mensual: r.mensual_days,
              trimestral: r.trimestral_days,
              semestral: r.semestral_days,
              anual: r.anual_days,
            })),
          }
        }
        if (error && !isMissingTableError(error)) throw error
      } catch {
        // fallback to static JSON + localStorage
      }
      const base = await fetchCalendarioBase()
      const overrides = readJsonStorage<Record<string, Partial<AreaDuration>>>(LS_DURATIONS, {})
      return {
        source: 'local',
        items: base.durations.map(d => ({ ...d, ...(overrides[d.area] ?? {}) })),
      }
    },
    staleTime: 60_000,
  })
}

export async function saveMaintenanceDuration(
  area: string,
  vals: { quincenal: number; mensual: number; trimestral: number; semestral: number; anual: number },
  source: DataSource,
) {
  const clamp = (n: number) => Math.max(1, Math.min(30, Math.round(n) || 1))
  const clean = {
    quincenal: clamp(vals.quincenal),
    mensual: clamp(vals.mensual),
    trimestral: clamp(vals.trimestral),
    semestral: clamp(vals.semestral),
    anual: clamp(vals.anual),
  }
  if (source === 'supabase') {
    const { error } = await supabase.rpc('save_maintenance_duration', {
      p_area: area,
      p_quincenal: clean.quincenal,
      p_mensual: clean.mensual,
      p_trimestral: clean.trimestral,
      p_semestral: clean.semestral,
      p_anual: clean.anual,
    })
    if (!error) return
    if (!isMissingTableError(error)) throw new Error(error.message)
  }
  const overrides = readJsonStorage<Record<string, Partial<AreaDuration>>>(LS_DURATIONS, {})
  overrides[area] = clean
  writeJsonStorage(LS_DURATIONS, overrides)
}

export function durationFor(durations: AreaDuration[], area: string | null | undefined, frequency: string): number | null {
  if (!area) return null
  const row = durations.find(d => d.area.toLowerCase() === area.toLowerCase())
  if (!row) return null
  switch (frequency) {
    case 'Quincenal': return row.quincenal
    case 'Mensual': return row.mensual
    case 'Trimestral': return row.trimestral
    case 'Semestral': return row.semestral
    case 'Anual': return row.anual
    default: return null
  }
}

/* ==================== 5. Calendario no diario + Edición (Jefe) ==================== */

const EXCLUDED_CALENDAR_FREQS = new Set(['Diaria', 'Inspección'])

export function useCalendarSchedule(from: string, to: string, durations: AreaDuration[], durSource: DataSource, machineId?: number) {
  return useQuery({
    queryKey: ['calendar_schedule', from, to, machineId ?? 'all', durSource, durations],
    queryFn: async (): Promise<{ items: ExtendedScheduleItem[]; source: DataSource }> => {
      const lookBack = new Date(`${from}T00:00:00Z`)
      lookBack.setUTCDate(lookBack.getUTCDate() - 31)
      const lookBackKey = lookBack.toISOString().slice(0, 10)

      // Only read directly from Supabase schedule if the new migration has been applied (durSource === 'supabase').
      // Otherwise use the updated 2027 Excel schedule (without Diaria/Inspección) + localStorage edits.
      if (durSource === 'supabase') {
        const rows: ExtendedScheduleItem[] = []
        for (let offset = 0; ; offset += 1000) {
          let q = supabase
            .from('maintenance_schedule')
            .select('id, machine_id, scheduled_date, frequency, area, days, manual_days, activity, status')
            .gte('scheduled_date', lookBackKey)
            .lte('scheduled_date', to)
            .neq('frequency', 'Diaria')
            .neq('frequency', 'Inspección')
            .order('scheduled_date')
            .order('id')
            .range(offset, offset + 999)
          if (machineId) q = q.eq('machine_id', machineId)
          const { data, error } = await q
          if (error) throw error
          rows.push(...((data ?? []) as ExtendedScheduleItem[]))
          if (!data || data.length < 1000) break
        }
        return {
          source: 'supabase',
          items: rows.map(r => ({
            ...r,
            days: r.manual_days ?? durationFor(durations, r.area, r.frequency) ?? r.days ?? 1,
          })),
        }
      }

      const base = await fetchCalendarioBase()
      const patch = readJsonStorage<SchedulePatchStore>(LS_SCHEDULE_PATCH, { updated: {}, created: [], deleted: [] })
      const deletedSet = new Set(patch.deleted)
      const all = [...base.events, ...patch.created]
        .filter(e => !deletedSet.has(e.id) && !EXCLUDED_CALENDAR_FREQS.has(e.frequency))
        .map(e => {
          const merged = { ...e, ...(patch.updated[e.id] ?? {}) }
          const effDays = merged.manual_days ?? durationFor(durations, merged.area, merged.frequency) ?? merged.days ?? 1
          return { ...merged, days: effDays }
        })
        .filter(e =>
          e.scheduled_date >= lookBackKey &&
          e.scheduled_date <= to &&
          (!machineId || e.machine_id === machineId),
        )
        .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || a.id - b.id)

      return { items: all, source: 'local' }
    },
    staleTime: 30_000,
  })
}

export async function nextCalendarDate(from: string, durSource: DataSource, machineId?: number): Promise<string | undefined> {
  if (durSource === 'supabase') {
    let q = supabase
      .from('maintenance_schedule')
      .select('scheduled_date')
      .gte('scheduled_date', from)
      .neq('frequency', 'Diaria')
      .neq('frequency', 'Inspección')
      .order('scheduled_date')
      .limit(1)
    if (machineId) q = q.eq('machine_id', machineId)
    const { data } = await q
    return data?.[0]?.scheduled_date as string | undefined
  }
  const base = await fetchCalendarioBase()
  const patch = readJsonStorage<SchedulePatchStore>(LS_SCHEDULE_PATCH, { updated: {}, created: [], deleted: [] })
  const deletedSet = new Set(patch.deleted)
  const dates = [...base.events, ...patch.created]
    .filter(e => !deletedSet.has(e.id) && !EXCLUDED_CALENDAR_FREQS.has(e.frequency))
    .map(e => ({ ...e, ...(patch.updated[e.id] ?? {}) }))
    .filter(e => e.scheduled_date >= from && (!machineId || e.machine_id === machineId))
    .map(e => e.scheduled_date)
    .sort()
  return dates[0]
}

export async function setCalendarStatus(id: number, done: boolean, source: DataSource) {
  if (source === 'supabase') {
    const { error } = await supabase.rpc('set_schedule_status', { p_id: id, p_done: done })
    if (error) throw new Error(error.message)
    return
  }
  const patch = readJsonStorage<SchedulePatchStore>(LS_SCHEDULE_PATCH, { updated: {}, created: [], deleted: [] })
  patch.updated[id] = { ...(patch.updated[id] ?? {}), status: done ? 'REALIZADO' : 'PROGRAMADO' }
  writeJsonStorage(LS_SCHEDULE_PATCH, patch)
}

export async function updateScheduleEvent(
  id: number,
  fields: { scheduled_date: string; manual_days: number | null; activity: string; frequency: string },
  source: DataSource,
) {
  if (source === 'supabase') {
    const { error } = await supabase.rpc('update_schedule_event', {
      p_id: id,
      p_scheduled_date: fields.scheduled_date,
      p_manual_days: fields.manual_days,
      p_activity: fields.activity,
      p_frequency: fields.frequency,
    })
    if (error) throw new Error(error.message)
    return
  }
  const patch = readJsonStorage<SchedulePatchStore>(LS_SCHEDULE_PATCH, { updated: {}, created: [], deleted: [] })
  patch.updated[id] = {
    ...(patch.updated[id] ?? {}),
    scheduled_date: fields.scheduled_date,
    manual_days: fields.manual_days,
    activity: fields.activity,
    frequency: fields.frequency,
  }
  writeJsonStorage(LS_SCHEDULE_PATCH, patch)
}

export async function createScheduleEvent(
  fields: { machine_id: number; machine_name: string; area: string; scheduled_date: string; frequency: string; manual_days: number | null; activity: string },
  source: DataSource,
) {
  if (source === 'supabase') {
    const { error } = await supabase.rpc('create_schedule_event', {
      p_machine_id: fields.machine_id,
      p_scheduled_date: fields.scheduled_date,
      p_frequency: fields.frequency,
      p_manual_days: fields.manual_days,
      p_activity: fields.activity,
    })
    if (error) throw new Error(error.message)
    return
  }
  const patch = readJsonStorage<SchedulePatchStore>(LS_SCHEDULE_PATCH, { updated: {}, created: [], deleted: [] })
  const nextId = 100_000 + patch.created.length + 1
  patch.created.push({
    id: nextId,
    machine_id: fields.machine_id,
    machine_name: fields.machine_name,
    area: fields.area,
    scheduled_date: fields.scheduled_date,
    frequency: fields.frequency,
    days: fields.manual_days ?? 1,
    manual_days: fields.manual_days,
    activity: fields.activity,
    status: 'PROGRAMADO',
  })
  writeJsonStorage(LS_SCHEDULE_PATCH, patch)
}

export async function deleteScheduleEvent(id: number, source: DataSource) {
  if (source === 'supabase') {
    const { error } = await supabase.rpc('delete_schedule_event', { p_id: id })
    if (error) throw new Error(error.message)
    return
  }
  const patch = readJsonStorage<SchedulePatchStore>(LS_SCHEDULE_PATCH, { updated: {}, created: [], deleted: [] })
  if (!patch.deleted.includes(id)) patch.deleted.push(id)
  writeJsonStorage(LS_SCHEDULE_PATCH, patch)
}

import type { AppState, Shift, Target } from '../types'
import { addDays, mondayOf, today, weekDates, weekdayIndex } from './dates'
import { effectiveShifts, scheduledShifts } from './calc'

export const uid = () => crypto.randomUUID()

export const emptyState = (): AppState => ({
  dentists: [],
  assistants: [],
  template: {},
  days: {},
  incidents: [],
  holidays: [],
})

export function getShifts(s: AppState, t: Target): Shift[] {
  return t.kind === 'date' ? effectiveShifts(s, t.date) : (s.template[t.weekday] ?? [])
}

const dropFrozen = (s: AppState, dates: string[]) =>
  s.frozen?.some((d) => dates.includes(d)) ? s.frozen.filter((d) => !dates.includes(d)) : s.frozen

function setShifts(s: AppState, t: Target, list: Shift[]): AppState {
  if (t.kind === 'date')
    return { ...s, days: { ...s.days, [t.date]: list }, frozen: dropFrozen(s, [t.date]) }
  const base = freezePast(s)
  return { ...base, template: { ...base.template, [t.weekday]: list } }
}

const FREEZE_DAYS = 730

/**
 * Antes de cambiar los horarios fijos, guarda tal cual estaban las semanas ya pasadas
 * para que el cambio solo afecte desde la semana actual en adelante.
 */
function freezePast(s: AppState): AppState {
  const starts = s.assistants
    .map((a) => a.contractStart || a.hireDate)
    .filter(Boolean)
    .sort()
  if (!starts.length) return s
  const end = addDays(mondayOf(today()), -1)
  const cap = addDays(end, -FREEZE_DAYS)
  const from = starts[0] > cap ? starts[0] : cap
  const days = { ...s.days }
  const added: string[] = []
  for (let d = from; d <= end; d = addDays(d, 1)) {
    if (d in s.days) continue
    const list = scheduledShifts(s, d)
    if (list.length === 0 && weekdayIndex(d) >= 5) continue
    days[d] = list
    added.push(d)
  }
  return added.length ? { ...s, days, frozen: [...(s.frozen ?? []), ...added] } : s
}

export function upsertShift(s: AppState, t: Target, shift: Shift): AppState {
  const list = t.kind === 'date' ? scheduledShifts(s, t.date) : getShifts(s, t)
  const exists = list.some((x) => x.id === shift.id)
  return setShifts(
    s,
    t,
    exists ? list.map((x) => (x.id === shift.id ? shift : x)) : [...list, shift],
  )
}

export function removeShift(s: AppState, t: Target, id: string): AppState {
  return setShifts(
    s,
    t,
    (t.kind === 'date' ? scheduledShifts(s, t.date) : getShifts(s, t)).filter((x) => x.id !== id),
  )
}

export function setRestDay(s: AppState, date: string, assistantId: string, rest: boolean): AppState {
  const restDays = { ...s.restDays }
  const people = (restDays[date] ?? []).filter((id) => id !== assistantId)
  if (rest) people.push(assistantId)
  if (people.length) restDays[date] = people
  else delete restDays[date]
  return { ...s, restDays }
}

/** Vuelve a usar la plantilla semanal en un día concreto. */
export function resetDay(s: AppState, date: string): AppState {
  const days = { ...s.days }
  const restDays = { ...s.restDays }
  delete days[date]
  delete restDays[date]
  return { ...s, days, restDays, frozen: dropFrozen(s, [date]) }
}

export function resetWeek(s: AppState, monday: string): AppState {
  return weekDates(monday).reduce(resetDay, s)
}

export function copyWeek(s: AppState, fromMonday: string, toMonday: string): AppState {
  const days = { ...s.days }
  const restDays = { ...s.restDays }
  weekDates(fromMonday).forEach((from, i) => {
    const to = addDays(toMonday, i)
    days[to] = scheduledShifts(s, from).map((x) => ({ ...x, id: uid() }))
    if (s.restDays?.[from]?.length) restDays[to] = [...s.restDays[from]]
    else delete restDays[to]
  })
  return { ...s, days, restDays, frozen: dropFrozen(s, weekDates(toMonday)) }
}

export function removeAssistant(s: AppState, id: string): AppState {
  const clean = (list: Shift[]) => list.filter((x) => x.assistantId !== id)
  const mapRecord = <K extends string | number>(r: Record<K, Shift[]>) =>
    Object.fromEntries(Object.entries<Shift[]>(r).map(([k, v]) => [k, clean(v)])) as Record<
      K,
      Shift[]
    >
  return {
    ...s,
    assistants: s.assistants.filter((a) => a.id !== id),
    incidents: s.incidents.filter((i) => i.assistantId !== id),
    restDays: Object.fromEntries(Object.entries(s.restDays ?? {}).map(([date, ids]) => [date, ids.filter((x) => x !== id)])),
    template: mapRecord(s.template),
    days: mapRecord(s.days),
  }
}

export function removeDentist(s: AppState, id: string): AppState {
  const detach = (list: Shift[]) =>
    list.map((x) => (x.dentistId === id ? { ...x, dentistId: null } : x))
  const mapRecord = <K extends string | number>(r: Record<K, Shift[]>) =>
    Object.fromEntries(Object.entries<Shift[]>(r).map(([k, v]) => [k, detach(v)])) as Record<
      K,
      Shift[]
    >
  return {
    ...s,
    dentists: s.dentists.filter((d) => d.id !== id),
    template: mapRecord(s.template),
    days: mapRecord(s.days),
  }
}

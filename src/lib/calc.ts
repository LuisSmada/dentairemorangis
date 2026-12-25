import type { AbsenceType, AppState, Assistant, Holiday, Incident, Shift } from '../types'
import { ABSENCE_TYPES, SCHOOL_MINUTES } from './meta'
import { eachDay, weekDates, weekdayIndex } from './dates'
import { frenchHolidays } from './holidays'
import { toMin } from './time'

export interface Totals {
  planned: number
  festivo: number
  vacation: number
  /** Enfant malade avec justificatif : jours payés (3 par an) */
  child: number
  unpaid: number
  sick: number
  absence: number
  late: number
  less: number
  recovered: number
  extra: number
  /** Horas realmente trabajadas */
  worked: number
  /** Horas a pagar: trabajadas + festivos + vacaciones */
  paid: number
}

export const emptyTotals = (): Totals => ({
  planned: 0,
  festivo: 0,
  vacation: 0,
  child: 0,
  unpaid: 0,
  sick: 0,
  absence: 0,
  late: 0,
  less: 0,
  recovered: 0,
  extra: 0,
  worked: 0,
  paid: 0,
})

export function addTotals(a: Totals, b: Totals): Totals {
  const out = emptyTotals()
  for (const k of Object.keys(out) as (keyof Totals)[]) out[k] = a[k] + b[k]
  return out
}

export function shiftMinutes(s: Shift): number {
  if (s.school) return SCHOOL_MINUTES
  return Math.max(0, toMin(s.end) - toMin(s.start) - s.breakMin)
}

export function shiftsMinutes(shifts: Shift[]): number {
  return shifts.reduce((sum, s) => sum + (s.school ? 0 : shiftMinutes(s)), 0) +
    (shifts.some((s) => s.school) ? SCHOOL_MINUTES : 0)
}

type TimeInterval = { start: number; end: number }

function absenceInterval(incident: Incident): TimeInterval | null {
  const start = incident.absenceStartTime
  const end = incident.absenceEndTime
  if (incident.type !== 'absence' || incident.minutes === null ||
    !start || !end || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start) ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(end) || toMin(end) <= toMin(start)) return null
  return { start: toMin(start), end: toMin(end) }
}

function subtractIntervals(interval: TimeInterval, exclusions: TimeInterval[]): TimeInterval[] {
  return exclusions.reduce((parts, exclusion) => parts.flatMap((part) => {
    if (exclusion.end <= part.start || exclusion.start >= part.end) return [part]
    return [
      ...(exclusion.start > part.start ? [{ start: part.start, end: exclusion.start }] : []),
      ...(exclusion.end < part.end ? [{ start: exclusion.end, end: part.end }] : []),
    ]
  }), [interval])
}

const clockTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

export function shiftTimesWithoutAbsences(shift: Shift, incidents: Incident[]): string[] {
  const exclusions = incidents.map(absenceInterval).filter((range): range is TimeInterval => range !== null)
  return subtractIntervals({ start: toMin(shift.start), end: toMin(shift.end) }, exclusions)
    .map((range) => `${clockTime(range.start)}–${clockTime(range.end)}`)
}

export function timedAbsenceNeedsManual(shifts: Shift[], school: boolean): boolean {
  return school || shifts.some((shift) =>
    shift.school || (shift.breakMin !== 0 &&
      !(shift.breakMin === 60 && toMin(shift.start) <= 13 * 60 && toMin(shift.end) >= 14 * 60)),
  )
}

function timedAbsenceMinutes(shifts: Shift[], range: TimeInterval, alreadyAbsent: TimeInterval[]): number {
  return shifts.reduce((total, shift) => {
    const start = Math.max(toMin(shift.start), range.start)
    const end = Math.min(toMin(shift.end), range.end)
    if (end <= start) return total
    const exclusions = shift.breakMin === 60
      ? [...alreadyAbsent, { start: 13 * 60, end: 14 * 60 }]
      : alreadyAbsent
    return total + subtractIntervals({ start, end }, exclusions)
      .reduce((sum, part) => sum + part.end - part.start, 0)
  }, 0)
}

function activeOn(state: AppState, assistantId: string, date: string): boolean {
  const a = state.assistants.find((x) => x.id === assistantId)
  if (!a) return true
  const start = a.contractStart || a.hireDate
  return !(start && start > date) && !(a.contractEnd && a.contractEnd < date)
}

/** La plantilla solo se aplica mientras el contrato de la persona está vigente. */
export function scheduledShifts(state: AppState, date: string): Shift[] {
  const custom = state.days[date]
  if (custom) return custom
  return (state.template[weekdayIndex(date)] ?? []).filter((s) => activeOn(state, s.assistantId, date))
}

export function isRestOverride(state: AppState, assistantId: string, date: string): boolean {
  return state.restDays?.[date]?.includes(assistantId) ?? false
}

export function effectiveShifts(state: AppState, date: string): Shift[] {
  return scheduledShifts(state, date).filter((shift) => !isRestOverride(state, shift.assistantId, date))
}

export function incidentsOn(state: AppState, assistantId: string, date: string) {
  return state.incidents.filter(
    (i) => i.assistantId === assistantId && i.startDate <= date && date <= i.endDate,
  )
}

const officialCache = new Map<number, Holiday[]>()

/** Festivos oficiales de Francia, siempre activos para cualquier año. */
export function officialHolidays(year: number): Holiday[] {
  let list = officialCache.get(year)
  if (!list) {
    list = frenchHolidays(year).map((h) => ({ id: `official-${h.date}`, ...h }))
    officialCache.set(year, list)
  }
  return list
}

export function holidayOn(state: AppState, date: string): Holiday | undefined {
  return (
    state.holidays.find((h) => h.date === date) ??
    officialHolidays(Number(date.slice(0, 4))).find((h) => h.date === date)
  )
}

export type DayStatus = 'holiday' | 'vacation' | 'child' | 'unpaid' | 'school' | 'rest'

/** Día de escuela (alternance): sin turno y con ese día marcado en la ficha de la persona. */
export function isSchoolDay(state: AppState, assistantId: string, date: string): boolean {
  const a = state.assistants.find((x) => x.id === assistantId)
  if (!a || !activeOn(state, assistantId, date) || isRestOverride(state, assistantId, date)) return false
  const shifts = effectiveShifts(state, date).filter((s) => s.assistantId === assistantId)
  return shifts.some((s) => s.school) || (shifts.length === 0 && !!a.schoolDays?.includes(weekdayIndex(date)))
}

/** Estado que colorea la casilla de una persona en un día. Festivo > vacaciones > sin sueldo > escuela > descanso. */
export function dayStatus(state: AppState, assistantId: string, date: string): DayStatus | null {
  if (holidayOn(state, date)) return 'holiday'
  const hasShift = effectiveShifts(state, date).some((s) => s.assistantId === assistantId)
  const school = isSchoolDay(state, assistantId, date)
  const incs = incidentsOn(state, assistantId, date)
  for (const type of ['vacation', 'child', 'unpaid'] as const) {
    // En rangos largos no se pintan los días sin turno (p. ej. fines de semana)
    if (incs.some((i) => i.type === type && (hasShift || school || i.startDate === i.endDate))) return type
  }
  if (isRestOverride(state, assistantId, date)) return 'rest'
  if (school) return 'school'
  if (!hasShift && weekdayIndex(date) < 5 && activeOn(state, assistantId, date)) return 'rest'
  return null
}

export function calcDay(state: AppState, assistantId: string, date: string): Totals {
  const t = emptyTotals()
  const shifts = effectiveShifts(state, date).filter((s) => s.assistantId === assistantId)
  t.planned =
    shiftsMinutes(shifts) +
    (shifts.length === 0 && isSchoolDay(state, assistantId, date) ? SCHOOL_MINUTES : 0)

  const incidents = incidentsOn(state, assistantId, date)
  let remaining = t.planned
  const timedAbsences: TimeInterval[] = []
  const manualTimedAbsences = timedAbsenceNeedsManual(shifts, isSchoolDay(state, assistantId, date))

  if (holidayOn(state, date)) {
    t.festivo = t.planned
    remaining = 0
  } else {
    for (const type of ABSENCE_TYPES) {
      for (const inc of incidents.filter((i) => i.type === type)) {
        if (remaining <= 0) break
        const range = absenceInterval(inc)
        const duration = range && !manualTimedAbsences
          ? timedAbsenceMinutes(shifts, range, timedAbsences)
          : inc.minutes ?? remaining
        if (range && !manualTimedAbsences) timedAbsences.push(range)
        const m = Math.min(duration, remaining)
        t[type as AbsenceType] += m
        remaining -= m
      }
    }
  }

  const sum = (type: string) =>
    incidents.filter((i) => i.type === type).reduce((s, i) => s + (i.minutes ?? 0), 0)
  t.late = Math.min(sum('late'), remaining)
  t.less = Math.min(sum('less'), remaining - t.late)
  t.recovered = sum('recovered')
  t.extra = sum('extra')

  t.worked = remaining - t.late - t.less + t.recovered + t.extra
  t.paid = t.worked + t.festivo + t.vacation + t.child
  return t
}

export function calcWeek(state: AppState, assistantId: string, monday: string) {
  const days = weekDates(monday).map((date) => ({
    date,
    totals: calcDay(state, assistantId, date),
  }))
  const total = days.reduce((acc, d) => addTotals(acc, d.totals), emptyTotals())
  return { days, total }
}

export function contractActive(a: Assistant, from: string, to: string): boolean {
  const start = a.contractStart || a.hireDate
  if (start && start > to) return false
  if (a.contractEnd && a.contractEnd < from) return false
  return true
}

/** Horas y días de un tipo de ausencia dentro de un año natural. */
export function yearAbsence(
  state: AppState,
  assistantId: string,
  type: AbsenceType,
  year: number,
) {
  const from = `${year}-01-01`
  const to = `${year}-12-31`
  const dates = new Set<string>()
  for (const inc of state.incidents) {
    if (inc.assistantId !== assistantId || inc.type !== type) continue
    const s = inc.startDate < from ? from : inc.startDate
    const e = inc.endDate > to ? to : inc.endDate
    eachDay(s, e).forEach((d) => dates.add(d))
  }
  let minutes = 0
  let days = 0
  for (const d of dates) {
    const m = calcDay(state, assistantId, d)[type]
    if (m > 0) {
      minutes += m
      days += 1
    }
  }
  return { minutes, days }
}

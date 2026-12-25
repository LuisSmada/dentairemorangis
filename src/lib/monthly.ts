import type { AppState, Assistant, Holiday, Incident, Shift } from '../types'
import {
  addTotals,
  calcDay,
  dayStatus,
  effectiveShifts,
  emptyTotals,
  holidayOn,
  incidentsOn,
  isRestOverride,
  isSchoolDay,
  shiftsMinutes,
  type DayStatus,
  type Totals,
} from './calc'
import { addDays, eachDay, formatCompact, formatShort, mondayOf, weekdayIndex } from './dates'
import { INCIDENT_META, SCHOOL_HOURS_TEXT, SCHOOL_MINUTES, STATUS_LABEL, personRoleLabel } from './meta'
import { tr } from '../i18n'
import { fmtDecimal, fmtMin, timeRange, toMin } from './time'

export interface DayRow {
  date: string
  weekday: number
  shifts: Shift[]
  school: boolean
  status: DayStatus | null
  holiday?: Holiday
  totals: Totals
  incidents: Incident[]
}

export interface ScheduleChange {
  date: string
  fixed: string
  actual: string
  startDelta: number | null
  endDelta: number | null
}

export interface WeekDifference {
  /** Numéro de la semaine dans le mois (S1, S2…) */
  n: number
  from: string
  to: string
  diff: number
}

export interface ScheduleDifference {
  date: string
  fixed: string
  actual: string
  diff: number
  fixedMinutes: number
  paidMinutes: number
  /** Jour de repos alors qu'un horaire habituel était prévu */
  rest: boolean
  /** École un jour qui n'est pas un jour d'école habituel */
  extraSchool: boolean
  /** Minutos de retraso cuando el retraso es la única causa de la diferencia */
  lateMinutes: number
  /** Motivo escrito en las incidencias del día (examen, médico…) */
  note: string
  came: boolean
  reason: string
}

export const weekLabel = (week: WeekDifference) => `S${week.n} : ${formatCompact(week.from)} – ${formatCompact(week.to)}`

export const weekDiffLabel = (minutes: number) =>
  Math.round(minutes) === 0 ? 'OK' : `${minutes > 0 ? '+' : ''}${fmtMin(minutes)}`

export const moreOrLessText = (minutes: number) =>
  minutes === 0
    ? tr('aucun écart')
    : minutes > 0
      ? tr('{duree} en plus', { duree: fmtMin(minutes) })
      : tr('{duree} en moins', { duree: fmtMin(-minutes) })

export const presenceLabel = (day: Pick<ScheduleDifference, 'came' | 'reason' | 'note' | 'rest' | 'fixedMinutes' | 'extraSchool'>) => {
  const label = day.rest
    ? tr('Repos (jour habituellement travaillé)')
    : day.extraSchool
      ? tr('École (jour supplémentaire)')
      : day.came
      ? day.fixedMinutes === 0
        ? tr('Présente (jour de repos habituel)')
        : tr('Présente')
      : tr('Absente : {motif}', { motif: day.reason })
  return day.note ? `${label} (${day.note})` : label
}

export const scheduleDifferenceText = (day: ScheduleDifference) =>
  day.lateMinutes > 0
    ? tr('{date} : {presence} ; retard de {duree} → {ecart}', {
        date: formatShort(day.date),
        presence: presenceLabel(day),
        duree: fmtMin(day.lateMinutes),
        ecart: moreOrLessText(day.diff),
      })
    : tr('{date} : {presence} ; prévu {prevu} ({prevuHeures}), comptabilisé {fait} ({faitHeures}) → {ecart}', {
        date: formatShort(day.date),
        presence: presenceLabel(day),
        prevu: day.fixed,
        prevuHeures: fmtMin(day.fixedMinutes),
        fait: day.actual,
        faitHeures: fmtMin(day.paidMinutes),
        ecart: moreOrLessText(day.diff),
      })

export const scheduleWeekText = (week: WeekDifference) =>
  tr('S{n} : {du} – {au} : {ecart}', { n: week.n, du: formatCompact(week.from), au: formatCompact(week.to), ecart: moreOrLessText(week.diff) })

export interface Sheet {
  person: Assistant
  month: string
  days: DayRow[]
  totals: Totals
  /** Minutos de referencia mensual o del intervalo semanal solicitado. */
  contractMinutes: number
  diff: number
  weeks: WeekDifference[]
  scheduleDifferences: ScheduleDifference[]
  scheduleWeeks: WeekDifference[]
  weekdaysInContract: number
  absences: { date: string; type: 'vacation' | 'child' | 'unpaid' | 'sick' | 'absence'; minutes: number; note: string }[]
  holidays: { date: string; name: string; minutes: number }[]
  movements: { date: string; type: 'late' | 'less' | 'recovered' | 'extra'; minutes: number; note: string }[]
  lateBalance: { before: number; late: number; less: number; recovered: number; pending: number }
  changes: ScheduleChange[]
  earliestStart: { time: string; date: string } | null
  latestStart: { time: string; date: string } | null
  earliestEnd: { time: string; date: string } | null
  latestEnd: { time: string; date: string } | null
}

export type SummaryDateKind = 'holiday' | 'vacation' | 'child' | 'unpaid' | 'sick' | 'absence' | 'late' | 'less' | 'recovered' | 'extra'

export function summaryDates(sheet: Sheet, kind: SummaryDateKind): string[] {
  if (kind === 'holiday') return sheet.days.filter((day) => day.holiday).map((day) => day.date)
  if (kind === 'late' || kind === 'less' || kind === 'recovered' || kind === 'extra')
    return [...new Set(sheet.movements.filter((movement) => movement.type === kind).map((movement) => movement.date))].sort()
  return sheet.days.filter((day) => day.incidents.some((incident) => incident.type === kind)).map((day) => day.date)
}

export interface SummaryEntry {
  date: string
  minutes: number | null
  /** Absence ou congé sans solde de quelques heures seulement (pas la journée entière) */
  partial: boolean
}

export function summaryEntries(sheet: Sheet, kind: SummaryDateKind): SummaryEntry[] {
  if (kind === 'absence' || kind === 'unpaid')
    return sheet.days
      .filter((day) => day.incidents.some((incident) => incident.type === kind))
      .map((day) => {
        const minutes = day.totals[kind]
        const partial = minutes > 0 && minutes < day.totals.planned
        return { date: day.date, minutes: partial ? minutes : null, partial }
      })
  if (kind !== 'late' && kind !== 'less' && kind !== 'recovered' && kind !== 'extra')
    return summaryDates(sheet, kind).map((date) => ({ date, minutes: null, partial: false }))
  const byDate = new Map<string, number>()
  for (const m of sheet.movements)
    if (m.type === kind) byDate.set(m.date, (byDate.get(m.date) ?? 0) + m.minutes)
  return [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, minutes]) => ({ date, minutes, partial: false }))
}

/** Texte d'une date : « - 5h00 21/12/26 » pour quelques heures d'absence, « 21/12/2026 · 0h30 » pour un retard, sinon la date. */
export function summaryEntryText(entry: SummaryEntry): string {
  if (entry.partial && entry.minutes !== null) return `- ${fmtMin(entry.minutes)} ${formatCompact(entry.date)}`
  return entry.minutes === null ? formatShort(entry.date) : `${formatShort(entry.date)} · ${fmtMin(entry.minutes)}`
}

export const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  const next = new Date(y, m, 1)
  const nextIso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`
  return { from: `${ym}-01`, to: addDays(nextIso, -1) }
}

export const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function monthlyContractMinutes(weeklyHours: number): number {
  const hours = Math.round((weeklyHours * 173.34 / 40 + Number.EPSILON) * 100) / 100
  return hours * 60
}

export function formatMonthlyHours(minutes: number, signed = false): string {
  const rounded = Math.round(Math.abs(minutes))
  const sign = rounded === 0 ? '' : minutes < 0 ? '−' : signed ? '+' : ''
  return `${sign}${fmtMin(rounded)}`
}

const span = (shifts: Shift[]) =>
  shifts.length
    ? {
        start: shifts.reduce((a, s) => (toMin(s.start) < toMin(a) ? s.start : a), shifts[0].start),
        end: shifts.reduce((a, s) => (toMin(s.end) > toMin(a) ? s.end : a), shifts[0].end),
      }
    : null

export const spanText = (shifts: Shift[]) =>
  shifts.length ? shifts.map((s) => `${s.start}–${s.end}`).join(' + ') : '–'

/** Minutes de l'horaire fixe (actuel) d'une personne pour un jour de la semaine (0 = lundi). */
function fixedMinutesOn(state: AppState, person: Assistant, weekday: number): number {
  const shifts = (state.template[weekday] ?? []).filter((s) => s.assistantId === person.id)
  return shifts.length === 0 && person.schoolDays?.includes(weekday) ? SCHOOL_MINUTES : shiftsMinutes(shifts)
}

export function buildSheet(
  state: AppState,
  person: Assistant,
  month: string,
  range?: { from: string; to: string },
  monthlyOnly = false,
): Sheet {
  const { from, to } = range ?? monthRange(month)
  const start = person.contractStart || person.hireDate || '0000-01-01'
  const end = person.contractEnd || '9999-12-31'
  const frozen = new Set(state.frozen ?? [])

  const days: DayRow[] = []
  const absences: Sheet['absences'] = []
  const holidays: Sheet['holidays'] = []
  const changes: ScheduleChange[] = []
  const scheduleDifferences: ScheduleDifference[] = []
  let weekdaysInContract = 0
  let fixedInRange = 0
  let totals = emptyTotals()

  const best = {
    earliestStart: null as Sheet['earliestStart'],
    latestStart: null as Sheet['latestStart'],
    earliestEnd: null as Sheet['earliestEnd'],
    latestEnd: null as Sheet['latestEnd'],
  }

  for (const date of eachDay(from, to)) {
    if (date < start || date > end) continue
    const weekday = weekdayIndex(date)

    const shifts = effectiveShifts(state, date)
      .filter((s) => s.assistantId === person.id)
      .sort((a, b) => toMin(a.start) - toMin(b.start))
    const t = calcDay(state, person.id, date)
    const incidents = incidentsOn(state, person.id, date)
    const holiday = holidayOn(state, date)
    const school = isSchoolDay(state, person.id, date)
    if (monthlyOnly && weekday >= 5 && t.worked === 0) continue
    if (weekday < 5) {
      weekdaysInContract++
      fixedInRange += fixedMinutesOn(state, person, weekday)
    }

    for (const type of ['vacation', 'child', 'unpaid', 'sick', 'absence'] as const)
      if (t[type] > 0)
        absences.push({
          date,
          type,
          minutes: t[type],
          note: incidents
            .filter((i) => i.type === type)
            .map((i) => [timeRange(i.absenceStartTime, i.absenceEndTime), i.note].filter(Boolean).join(' · '))
            .filter(Boolean)
            .join(', '),
        })
    if (holiday && weekday < 5) holidays.push({ date, name: holiday.name, minutes: t.festivo })

    const hasActivity = shifts.length > 0 || school || t.worked !== 0 || incidents.length > 0
    if (weekday < 5 || hasActivity) {
      days.push({ date, weekday, shifts, school, status: dayStatus(state, person.id, date), holiday, totals: t, incidents })
      totals = addTotals(totals, t)
    }

    const fixedShifts = (state.template[weekday] ?? []).filter((s) => s.assistantId === person.id)
    const fixedSchool = fixedShifts.length === 0 && !!person.schoolDays?.includes(weekday)
    const fixedMinutes = fixedSchool ? SCHOOL_MINUTES : shiftsMinutes(fixedShifts)
    // Les heures d'absence partielle (absence, congé sans solde, arrêt maladie) ont leur propre colonne : on ne les compte pas ici une seconde fois
    const partialAbsence = t.worked > 0 ? t.absence + t.unpaid + t.sick : 0
    const scheduleDiff = t.paid - fixedMinutes + partialAbsence
    // École un jour qui n'est pas un jour d'école habituel : toujours signalée, même sans écart d'heures
    const extraSchool = school && t.worked > 0 && !fixedSchool && !fixedShifts.some((s) => s.school)
    // Jour de repos déplacé : le repos habituel est travaillé ou un jour habituellement travaillé devient repos
    const isRestDay =
      t.worked === 0 && !holiday && !(['vacation', 'child', 'unpaid', 'sick', 'absence'] as const).some((type) => t[type] > 0)
    if (scheduleDiff !== 0 || extraSchool) {
      const absentReason = holiday
        ? STATUS_LABEL.holiday
        : (['vacation', 'child', 'unpaid', 'sick', 'absence'] as const).filter((type) => t[type] > 0).map((type) => INCIDENT_META[type].label)[0] ??
          STATUS_LABEL.rest
      scheduleDifferences.push({
        date,
        fixed: fixedSchool ? SCHOOL_HOURS_TEXT : fixedMinutes === 0 ? STATUS_LABEL.rest : spanText(fixedShifts),
        actual: isRestDay
          ? STATUS_LABEL.rest
          : t.worked === 0
            ? '–'
            : school
              ? tr('École {heures}', { heures: shifts.length > 0 ? spanText(shifts) : SCHOOL_HOURS_TEXT })
              : spanText(shifts),
        rest: isRestDay,
        extraSchool,
        diff: scheduleDiff,
        fixedMinutes,
        paidMinutes: t.paid,
        lateMinutes: scheduleDiff === -t.late ? t.late : 0,
        note: incidents.map((i) => i.note.trim()).filter(Boolean).join(', '),
        came: t.worked > 0,
        reason: t.worked > 0 ? '' : absentReason,
      })
    }

    const actual = span(shifts)
    if (actual) {
      if (!best.earliestStart || toMin(actual.start) < toMin(best.earliestStart.time))
        best.earliestStart = { time: actual.start, date }
      if (!best.latestStart || toMin(actual.start) > toMin(best.latestStart.time))
        best.latestStart = { time: actual.start, date }
      if (!best.earliestEnd || toMin(actual.end) < toMin(best.earliestEnd.time))
        best.earliestEnd = { time: actual.end, date }
      if (!best.latestEnd || toMin(actual.end) > toMin(best.latestEnd.time))
        best.latestEnd = { time: actual.end, date }
    }

    // Semanas cambiadas a mano respecto al horario fijo
    if ((date in state.days && !frozen.has(date)) || isRestOverride(state, person.id, date)) {
      const fixed = span(fixedShifts)
      if (isRestOverride(state, person.id, date) && (fixed || person.schoolDays?.includes(weekday))) {
        changes.push({
          date,
          fixed: fixed ? spanText(fixedShifts) : SCHOOL_HOURS_TEXT,
          actual: tr('Repos'),
          startDelta: null,
          endDelta: null,
        })
      } else if (fixed || actual) {
        const same = fixed && actual && fixed.start === actual.start && fixed.end === actual.end
        if (!same)
          changes.push({
            date,
            fixed: spanText(fixedShifts),
            actual: spanText(shifts),
            startDelta: fixed && actual ? toMin(actual.start) - toMin(fixed.start) : null,
            endDelta: fixed && actual ? toMin(actual.end) - toMin(fixed.end) : null,
          })
      }
    }
  }

  const movements = state.incidents
    .filter(
      (i) =>
        i.assistantId === person.id &&
        (i.type === 'late' || i.type === 'less' || i.type === 'recovered' || i.type === 'extra') &&
        i.startDate >= from &&
        i.startDate <= to &&
        (!monthlyOnly || days.some((day) => day.date === i.startDate)),
    )
    .flatMap((i) => {
      // Fiche mensuelle : une saisie sur plusieurs jours est détaillée jour par jour, comme dans le calcul des heures
      const dates = monthlyOnly
        ? days.filter((day) => day.date >= i.startDate && day.date <= i.endDate).map((day) => day.date)
        : [i.startDate]
      return dates.map((date) => ({
        date,
        type: i.type as 'late' | 'less' | 'recovered' | 'extra',
        minutes: i.minutes ?? 0,
        note: i.note,
      }))
    })
    .sort((a, b) => a.date.localeCompare(b.date))

  const sumBefore = (type: 'late' | 'less' | 'recovered') =>
    state.incidents
      .filter((i) => i.assistantId === person.id && i.type === type && i.startDate < from)
      .reduce((s, i) => s + (i.minutes ?? 0), 0)
  const sumOf = (type: 'late' | 'less' | 'recovered') =>
    movements.filter((m) => m.type === type).reduce((s, m) => s + m.minutes, 0)
  const late = sumOf('late')
  const less = sumOf('less')
  const recovered = sumOf('recovered')
  const before = sumBefore('late') + sumBefore('less') - sumBefore('recovered')

  const totalWeekdays = eachDay(from, to).filter((date) => weekdayIndex(date) < 5).length
  // Semaine tronquée par le mois : le contrat est réparti selon l'horaire fixe de la personne (une personne
  // qui ne travaille pas le lundi n'a pas 7 h à faire le lundi), à défaut au prorata des jours ouvrés.
  const truncatedWeek = !!range && monthlyOnly && (weekdayIndex(from) !== 0 || weekdayIndex(to) < 4)
  const weekFixedMinutes = [0, 1, 2, 3, 4].reduce((sum, d) => sum + fixedMinutesOn(state, person, d), 0)
  const contractMinutes = range
    ? truncatedWeek && weekFixedMinutes > 0
      ? (person.weeklyHours * 60 * fixedInRange) / weekFixedMinutes
      : (person.weeklyHours * 60 * weekdaysInContract) / 5
    : totalWeekdays
      ? Math.round((monthlyContractMinutes(person.weeklyHours) / 60 * weekdaysInContract / totalWeekdays + Number.EPSILON) * 100) / 100 * 60
      : 0

  return {
    person,
    month,
    days,
    totals,
    contractMinutes,
    diff: range
      ? totals.paid - contractMinutes
      : Math.sign(totals.paid - contractMinutes) *
        Math.round((Math.abs(totals.paid - contractMinutes) / 60 + Number.EPSILON) * 100) / 100 * 60,
    weeks: [],
    scheduleDifferences,
    scheduleWeeks: [],
    weekdaysInContract,
    absences,
    holidays,
    movements,
    lateBalance: { before, late, less, recovered, pending: before + late + less - recovered },
    changes,
    ...best,
  }
}

export function monthSheets(state: AppState, month: string): Sheet[] {
  const { from, to } = monthRange(month)
  return state.assistants
    .filter((a) => {
      const start = a.contractStart || a.hireDate
      return !(start && start > to) && !(a.contractEnd && a.contractEnd < from)
    })
    .map((a) => {
      const sheet = buildSheet(state, a, month, undefined, true)
      const weeks: WeekDifference[] = []
      const scheduleWeeks: WeekDifference[] = []
      let n = 0
      let weeksContract = 0
      for (let monday = mondayOf(from); monday <= to; monday = addDays(monday, 7)) {
        // Semaines du lundi au vendredi, limitées aux jours du mois affiché
        const start = monday < from ? from : monday
        const friday = addDays(monday, 4)
        const end = friday > to ? to : friday
        if (start > end) continue
        n++
        const week = buildSheet(state, a, month, { from: start, to: end }, true)
        weeksContract += week.contractMinutes
        if (week.weekdaysInContract > 0 || Math.round(week.diff) !== 0) weeks.push({ n, from: start, to: end, diff: week.diff })
        const scheduleDiff = week.scheduleDifferences.reduce((sum, day) => sum + day.diff, 0)
        if (week.scheduleDifferences.length > 0) scheduleWeeks.push({ n, from: start, to: end, diff: scheduleDiff })
      }
      // Le contrat du mois est la somme des contrats de ses semaines : l'écart mensuel est ainsi cohérent avec les semaines
      const contractMinutes = Math.round(weeksContract)
      return { ...sheet, weeks, scheduleWeeks, contractMinutes, diff: sheet.totals.paid - contractMinutes }
    })
}

export const deltaText = (m: number, what: 'start' | 'end') =>
  m === 0
    ? tr('inchangé')
    : what === 'start'
      ? `${fmtMin(Math.abs(m))} ${m < 0 ? tr('plus tôt') : tr('plus tard')}`
      : `${fmtMin(Math.abs(m))} ${m < 0 ? tr('plus tôt') : tr('plus tard')}`

const cell = (v: string) => `"${v.replace(/"/g, '""')}"`

export type LogKind =
  | 'vacation'
  | 'child'
  | 'unpaid'
  | 'sick'
  | 'absence'
  | 'holiday'
  | 'late'
  | 'less'
  | 'recovered'
  | 'extra'
  | 'change'

export const LOG_LABEL: Record<LogKind, string> = {
  get vacation() {
    return tr('Congés payés')
  },
  get child() {
    return tr('Enfant malade avec justificatif')
  },
  get unpaid() {
    return tr('Congé sans solde')
  },
  get sick() {
    return tr('Arrêt maladie')
  },
  get absence() {
    return tr('Absence')
  },
  get holiday() {
    return tr('Jour férié')
  },
  get late() {
    return tr('Retard')
  },
  get less() {
    return tr('Heures en moins')
  },
  get recovered() {
    return tr('Heures récupérées')
  },
  get extra() {
    return tr('Heures en plus')
  },
  get change() {
    return tr("Changement d'horaire")
  },
}

export interface LogEntry {
  date: string
  personId: string
  person: string
  kind: LogKind
  minutes: number | null
  /** Horario de ese día (o, en un cambio, horario fijo → horario real) */
  schedule: string
  note: string
}

/** Todos los días con algo que seguir (ausencias, congés, festivos, retrasos, recuperaciones, cambios de horario). */
export function sheetsLog(sheets: Sheet[]): LogEntry[] {
  const out: LogEntry[] = []
  for (const s of sheets) {
    const dayText = new Map(
      s.days.map((d) => [d.date, d.school ? tr('École {hours}', { hours: SCHOOL_HOURS_TEXT }) : spanText(d.shifts)]),
    )
    const base = { personId: s.person.id, person: s.person.name }
    for (const a of s.absences)
      out.push({ ...base, date: a.date, kind: a.type, minutes: a.minutes, schedule: dayText.get(a.date) ?? '', note: a.note })
    for (const h of s.holidays)
      out.push({
        ...base,
        date: h.date,
        kind: 'holiday',
        minutes: h.minutes > 0 ? h.minutes : null,
        schedule: dayText.get(h.date) ?? '',
        note: h.name,
      })
    for (const m of s.movements)
      out.push({ ...base, date: m.date, kind: m.type, minutes: m.minutes, schedule: dayText.get(m.date) ?? '', note: m.note })
    for (const c of s.changes) {
      const note =
        c.actual === tr('Repos')
          ? tr('Repos pour cette date')
          : c.fixed === '–'
          ? tr("Jour travaillé hors de l'horaire fixe")
          : c.actual === '–'
            ? tr("N'a pas travaillé l'horaire fixe")
            : tr('Arrivée {start}, départ {end}', {
                start: c.startDelta === null ? '–' : deltaText(c.startDelta, 'start'),
                end: c.endDelta === null ? '–' : deltaText(c.endDelta, 'end'),
              })
      out.push({
        ...base,
        date: c.date,
        kind: 'change',
        minutes: null,
        schedule: tr('Fixe {fixed} → {actual}', { fixed: c.fixed, actual: c.actual }),
        note,
      })
    }
  }
  return out.sort(
    (a, b) => a.date.localeCompare(b.date) || a.person.localeCompare(b.person) || a.kind.localeCompare(b.kind),
  )
}

export function logCsvRows(entries: LogEntry[]): string[][] {
  return [
    [tr('Date'), tr('Personne'), tr('Événement'), tr('Durée (h)'), tr('Horaire'), tr('Détail')],
    ...entries.map((e) => [
      e.date,
      e.person,
      LOG_LABEL[e.kind],
      e.minutes === null ? '' : fmtDecimal(e.minutes),
      e.schedule,
      e.note,
    ]),
  ]
}

export const toCsv = (lines: string[][]) => lines.map((r) => r.map(cell).join(';')).join('\r\n')

/** CSV pour la comptable : résumé du mois, suivi détaillé et, si demandé, le détail jour par jour des personnes choisies. */
export function monthCsv(sheets: Sheet[], detailSheets: Sheet[] = [], includeLog = true): string {
  const dateKinds: SummaryDateKind[] = ['holiday', 'vacation', 'child', 'unpaid', 'sick', 'absence', 'late', 'less', 'recovered', 'extra']
  const lines: string[][] = [
    [
      tr('Mois'), tr('Personne'), tr('Poste'), tr('Contrat'), tr('Début du contrat'), tr('Fin du contrat'), tr('Pass Navigo'), tr('Heures contrat/sem.'), tr('Heures contrat du mois'),
      tr('Prévues'), tr('Réalisées'), tr('Jours fériés'), tr('Congés payés'), tr('Enfant malade'), tr('Congés sans solde'), tr('Arrêt maladie'),
      tr('Absence'), tr('Retards'), tr('Heures en moins'), tr('Récupérées'), tr('Heures en plus'), tr('Écart vs contrat'),
      ...dateKinds.map((kind) => tr('Dates : {type}', { type: LOG_LABEL[kind] })),
      tr('Écarts hebdomadaires'),
      tr("Changements d'horaires, jour par jour"),
      tr("Total par semaine des changements d'horaires"),
    ],
  ]
  for (const s of sheets) {
    const t = s.totals
    lines.push([
      s.month,
      s.person.name,
      personRoleLabel(s.person),
      tr(s.person.contractType),
      s.person.contractStart,
      s.person.contractEnd,
      s.person.navigoPass ? tr('Oui') : tr('Non'),
      String(s.person.weeklyHours).replace('.', ','),
      fmtDecimal(s.contractMinutes),
      fmtDecimal(t.planned),
      fmtDecimal(t.worked),
      fmtDecimal(t.festivo),
      fmtDecimal(t.vacation),
      fmtDecimal(t.child),
      fmtDecimal(t.unpaid),
      fmtDecimal(t.sick),
      fmtDecimal(t.absence),
      fmtDecimal(t.late),
      fmtDecimal(t.less),
      fmtDecimal(t.recovered),
      fmtDecimal(t.extra),
      fmtDecimal(s.diff),
      ...dateKinds.map((kind) =>
        summaryEntries(s, kind).map((e) => (e.partial ? summaryEntryText(e) : e.minutes === null ? e.date : `${e.date} (${fmtMin(e.minutes)})`)).join(', '),
      ),
      s.weeks.map((week) => `${weekLabel(week)} : ${weekDiffLabel(week.diff)}`).join(' | '),
      s.scheduleDifferences.map(scheduleDifferenceText).join(' | '),
      s.scheduleWeeks.map(scheduleWeekText).join(' | '),
    ])
  }
  if (includeLog) {
    lines.push([])
    lines.push([tr('SUIVI DÉTAILLÉ DU MOIS')])
    lines.push(...logCsvRows(sheetsLog(sheets)))
  }
  if (detailSheets.length > 0) {
    lines.push([])
    lines.push([tr('DÉTAIL JOUR PAR JOUR')])
    lines.push([tr('Personne'), tr('Date'), tr('Horaire'), tr('Statut'), tr('Réalisées'), tr('Incidents')])
    for (const s of detailSheets)
      for (const d of s.days)
        lines.push([
          s.person.name,
          d.date,
          d.school ? tr('École {hours}', { hours: SCHOOL_HOURS_TEXT }) : spanText(d.shifts),
          d.status ? STATUS_LABEL[d.status] : '',
          fmtDecimal(d.totals.worked),
          d.incidents.map((i) => `${INCIDENT_META[i.type].short}${timeRange(i.absenceStartTime, i.absenceEndTime) ? ` ${timeRange(i.absenceStartTime, i.absenceEndTime)}` : ''}${i.minutes != null && !timeRange(i.absenceStartTime, i.absenceEndTime) ? ` ${fmtDecimal(i.minutes)}h` : ''}${i.note ? ` (${i.note})` : ''}`).join(' | '),
        ])
  }
  return toCsv(lines)
}

export function individualSheetCsv(sheet: Sheet): string {
  const balance = sheet.lateBalance
  const details = [
    [],
    [tr("Date d'entrée"), sheet.person.hireDate],
    [tr('Solde précédent :'), fmtDecimal(balance.before)],
    [tr('Retards :'), fmtDecimal(balance.late)],
    [tr('Heures en moins :'), fmtDecimal(balance.less)],
    [tr('Récupérées :'), fmtDecimal(balance.recovered)],
    [tr('Reste à récupérer :'), fmtDecimal(balance.pending)],
    [],
    [tr('Arrivées et départs')],
    [tr('Date'), tr('Horaire fixe'), tr('Horaire ce jour-là'), tr('Arrivée'), tr('Départ')],
    ...sheet.changes.map((change) => [
      change.date,
      change.fixed,
      change.actual,
      change.startDelta === null ? '' : deltaText(change.startDelta, 'start'),
      change.endDelta === null ? '' : deltaText(change.endDelta, 'end'),
    ]),
  ]
  return `${monthCsv([sheet], [sheet], false)}\r\n${toCsv(details)}`
}

export function monthEmailBody(sheets: Sheet[], monthLabel: string): string {
  const rows = sheets.map((s) =>
    tr(
      '{name} : réalisées {worked} (contrat {contract}, écart {diff}). Congés payés {vacation}, enfant malade avec justificatif {child}, congé sans solde {unpaid}, arrêt maladie {sick}, absences {absence}, jours fériés {holiday}, retards {late}, heures en moins {less}, récupérées {recovered}, heures en plus {extra}.',
      {
        name: s.person.name,
        worked: fmtMin(s.totals.worked),
        contract: formatMonthlyHours(s.contractMinutes),
        diff: formatMonthlyHours(s.diff, true),
        vacation: fmtMin(s.totals.vacation),
        child: fmtMin(s.totals.child),
        unpaid: fmtMin(s.totals.unpaid),
        sick: fmtMin(s.totals.sick),
        absence: fmtMin(s.totals.absence),
        holiday: fmtMin(s.totals.festivo),
        late: fmtMin(s.totals.late),
        less: fmtMin(s.totals.less),
        recovered: fmtMin(s.totals.recovered),
        extra: fmtMin(s.totals.extra),
      },
    ),
  )
  return tr(
    'Bonjour,\n\nRécapitulatif des heures de {month} :\n\n{rows}\n\nVous trouverez ci-joint la fiche mensuelle avec le détail jour par jour.\n\nCordialement',
    { month: monthLabel, rows: rows.join('\n') },
  )
}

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
  type DayStatus,
  type Totals,
} from './calc'
import { addDays, eachDay, mondayOf, weekdayIndex } from './dates'
import { INCIDENT_META, SCHOOL_HOURS_TEXT, STATUS_LABEL, personRoleLabel } from './meta'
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
  from: string
  to: string
  diff: number
}

export interface Sheet {
  person: Assistant
  month: string
  days: DayRow[]
  totals: Totals
  /** Minutos de referencia mensual o del intervalo semanal solicitado. */
  contractMinutes: number
  diff: number
  weeks: WeekDifference[]
  weekdaysInContract: number
  absences: { date: string; type: 'vacation' | 'unpaid' | 'sick' | 'absence'; minutes: number; note: string }[]
  holidays: { date: string; name: string; minutes: number }[]
  movements: { date: string; type: 'late' | 'less' | 'recovered' | 'extra'; minutes: number; note: string }[]
  lateBalance: { before: number; late: number; less: number; recovered: number; pending: number }
  changes: ScheduleChange[]
  earliestStart: { time: string; date: string } | null
  latestStart: { time: string; date: string } | null
  earliestEnd: { time: string; date: string } | null
  latestEnd: { time: string; date: string } | null
}

export type SummaryDateKind = 'holiday' | 'vacation' | 'unpaid' | 'sick' | 'absence' | 'late' | 'less' | 'recovered' | 'extra'

export function summaryDates(sheet: Sheet, kind: SummaryDateKind): string[] {
  if (kind === 'holiday') return sheet.days.filter((day) => day.holiday).map((day) => day.date)
  if (kind === 'late' || kind === 'less' || kind === 'recovered' || kind === 'extra')
    return [...new Set(sheet.movements.filter((movement) => movement.type === kind).map((movement) => movement.date))].sort()
  return sheet.days.filter((day) => day.incidents.some((incident) => incident.type === kind)).map((day) => day.date)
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

export function buildSheet(
  state: AppState,
  person: Assistant,
  month: string,
  range?: { from: string; to: string },
): Sheet {
  const { from, to } = range ?? monthRange(month)
  const start = person.contractStart || person.hireDate || '0000-01-01'
  const end = person.contractEnd || '9999-12-31'
  const frozen = new Set(state.frozen ?? [])

  const days: DayRow[] = []
  const absences: Sheet['absences'] = []
  const holidays: Sheet['holidays'] = []
  const changes: ScheduleChange[] = []
  let weekdaysInContract = 0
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
    if (weekday < 5) weekdaysInContract++

    const shifts = effectiveShifts(state, date)
      .filter((s) => s.assistantId === person.id)
      .sort((a, b) => toMin(a.start) - toMin(b.start))
    const t = calcDay(state, person.id, date)
    const incidents = incidentsOn(state, person.id, date)
    const holiday = holidayOn(state, date)
    const school = isSchoolDay(state, person.id, date)

    for (const type of ['vacation', 'unpaid', 'sick', 'absence'] as const)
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
      const fixedShifts = (state.template[weekday] ?? []).filter((s) => s.assistantId === person.id)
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
        i.startDate <= to,
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((i) => ({
      date: i.startDate,
      type: i.type as 'late' | 'less' | 'recovered' | 'extra',
      minutes: i.minutes ?? 0,
      note: i.note,
    }))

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
  const contractMinutes = range
    ? (person.weeklyHours * 60 * weekdaysInContract) / 5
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
      const sheet = buildSheet(state, a, month)
      const weeks: WeekDifference[] = []
      for (let monday = mondayOf(from); monday <= to; monday = addDays(monday, 7)) {
        // Seuls les jours du mois affiché comptent ; le contrat est calculé au prorata de ces jours.
        const start = monday < from ? from : monday
        const sunday = addDays(monday, 6)
        const end = sunday > to ? to : sunday
        const week = buildSheet(state, a, month, { from: start, to: end })
        if (Math.round(week.diff) !== 0) weeks.push({ from: start, to: end, diff: week.diff })
      }
      return { ...sheet, weeks }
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
  const dateKinds: SummaryDateKind[] = ['holiday', 'vacation', 'unpaid', 'sick', 'absence', 'late', 'less', 'recovered', 'extra']
  const lines: string[][] = [
    [
      tr('Mois'), tr('Personne'), tr('Poste'), tr('Contrat'), tr('Début du contrat'), tr('Fin du contrat'), tr('Pass Navigo'), tr('Heures contrat/sem.'), tr('Heures contrat du mois'),
      tr('Prévues'), tr('Réalisées'), tr('Jours fériés'), tr('Congés payés'), tr('Congés sans solde'), tr('Arrêt maladie'),
      tr('Absence'), tr('Retards'), tr('Heures en moins'), tr('Récupérées'), tr('Heures en plus'), tr('Écart vs contrat'),
      ...dateKinds.map((kind) => tr('Dates : {type}', { type: LOG_LABEL[kind] })),
      tr('Écarts hebdomadaires'),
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
      fmtDecimal(t.unpaid),
      fmtDecimal(t.sick),
      fmtDecimal(t.absence),
      fmtDecimal(t.late),
      fmtDecimal(t.less),
      fmtDecimal(t.recovered),
      fmtDecimal(t.extra),
      fmtDecimal(s.diff),
      ...dateKinds.map((kind) => summaryDates(s, kind).join(', ')),
      s.weeks.map((week) => `${week.from} – ${week.to}: ${week.diff > 0 ? '+' : ''}${fmtMin(week.diff)}`).join(' | '),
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
      '{name} : réalisées {worked} (contrat {contract}, écart {diff}). Congés payés {vacation}, congé sans solde {unpaid}, arrêt maladie {sick}, absences {absence}, jours fériés {holiday}, retards {late}, heures en moins {less}, récupérées {recovered}, heures en plus {extra}.',
      {
        name: s.person.name,
        worked: fmtMin(s.totals.worked),
        contract: formatMonthlyHours(s.contractMinutes),
        diff: formatMonthlyHours(s.diff, true),
        vacation: fmtMin(s.totals.vacation),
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

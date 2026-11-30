import type { AppState, Assistant, Incident, IncidentType, Shift } from '../types'

export type Row = Record<string, unknown>

/** Ordre parents → enfants : les écritures respectent les clés étrangères. */
export const TABLES = [
  { name: 'dentists', key: ['id'] },
  { name: 'assistants', key: ['id'] },
  { name: 'custom_days', key: ['day'] },
  { name: 'shifts', key: ['id'] },
  { name: 'incidents', key: ['id'] },
  { name: 'rest_days', key: ['day', 'assistant_id'] },
  { name: 'holidays', key: ['id'] },
  { name: 'week_people', key: ['monday', 'assistant_id'] },
  { name: 'frozen_days', key: ['day'] },
  { name: 'app_patches', key: ['id'] },
  { name: 'settings', key: ['key'] },
] as const

export type TableDef = (typeof TABLES)[number]
export type Rows = Record<string, Map<string, Row>>
export type Changes = Record<string, { upserts: Row[]; deletes: Row[] }>

const keyOf = (table: TableDef, row: Row) => table.key.map((column) => String(row[column])).join('|')

const emptyRows = (): Rows => Object.fromEntries(TABLES.map((t) => [t.name, new Map<string, Row>()]))

const orNull = (value: string | undefined) => (value ? value : null)

export function toRows(s: AppState): Rows {
  const rows = emptyRows()
  const put = (name: TableDef['name'], row: Row) => {
    const table = TABLES.find((t) => t.name === name)!
    rows[name].set(keyOf(table, row), row)
  }
  const dentistIds = new Set(s.dentists.map((d) => d.id))
  const assistantIds = new Set(s.assistants.map((a) => a.id))

  s.dentists.forEach((d, position) => put('dentists', { id: d.id, name: d.name, color: d.color, position }))
  s.assistants.forEach((a, position) =>
    put('assistants', {
      id: a.id,
      name: a.name,
      color: orNull(a.color),
      role: orNull(a.role),
      assistant_specialty: orNull(a.assistantSpecialty),
      school_days: a.schoolDays?.length ? a.schoolDays : null,
      contract_type: a.contractType,
      hire_date: orNull(a.hireDate),
      contract_start: orNull(a.contractStart),
      contract_end: orNull(a.contractEnd),
      weekly_hours: a.weeklyHours,
      navigo_pass: !!a.navigoPass,
      notes: a.notes ?? '',
      position,
    }),
  )

  // Un même créneau peut être copié sur plusieurs jours avec le même identifiant : la clé ajoute le jour.
  const putShift = (x: Shift, weekday: number | null, date: string | null) => {
    if (!assistantIds.has(x.assistantId)) return
    put('shifts', {
      id: `${x.id}:${weekday !== null ? `w${weekday}` : date}`,
      shift_id: x.id,
      weekday,
      shift_date: date,
      assistant_id: x.assistantId,
      dentist_id: x.dentistId && dentistIds.has(x.dentistId) ? x.dentistId : null,
      start_time: x.start,
      end_time: x.end,
      break_min: Math.round(Number(x.breakMin) || 0),
      label: orNull(x.label),
      school: !!x.school,
    })
  }
  for (const [day, list] of Object.entries(s.template)) {
    const weekday = Number(day)
    if (Number.isInteger(weekday) && weekday >= 0 && weekday <= 6) list.forEach((x) => putShift(x, weekday, null))
  }
  for (const [date, list] of Object.entries(s.days)) {
    put('custom_days', { day: date })
    list.forEach((x) => putShift(x, null, date))
  }

  for (const i of s.incidents) {
    if (!assistantIds.has(i.assistantId)) continue
    put('incidents', {
      id: i.id,
      assistant_id: i.assistantId,
      type: i.type,
      start_date: i.startDate,
      end_date: i.endDate,
      minutes: i.minutes === null || i.minutes === undefined ? null : Math.round(i.minutes),
      absence_start_time: orNull(i.absenceStartTime),
      absence_end_time: orNull(i.absenceEndTime),
      note: i.note ?? '',
    })
  }
  for (const [day, ids] of Object.entries(s.restDays ?? {}))
    for (const id of new Set(ids)) if (assistantIds.has(id)) put('rest_days', { day, assistant_id: id })
  for (const h of s.holidays) put('holidays', { id: h.id, day: h.date, name: h.name })
  for (const [monday, ids] of Object.entries(s.weekPeople ?? {}))
    for (const id of new Set(ids)) if (assistantIds.has(id)) put('week_people', { monday, assistant_id: id })
  for (const day of s.frozen ?? []) put('frozen_days', { day })
  for (const id of s.patches ?? []) put('app_patches', { id })
  put('settings', { key: 'accountant_email', value: s.accountantEmail ?? '' })
  return rows
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const optional = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
const byText = <T,>(pick: (item: T) => string) => (a: T, b: T) => (pick(a) < pick(b) ? -1 : pick(a) > pick(b) ? 1 : 0)

export function fromRows(data: Record<string, Row[]>): AppState {
  const get = (name: TableDef['name']) => data[name] ?? []
  const position = (row: Row) => Number(row.position) || 0

  const dentists = [...get('dentists')]
    .sort((a, b) => position(a) - position(b) || byText<Row>((r) => text(r.id))(a, b))
    .map((r) => ({ id: text(r.id), name: text(r.name), color: text(r.color) }))

  const assistants: Assistant[] = [...get('assistants')]
    .sort((a, b) => position(a) - position(b) || byText<Row>((r) => text(r.id))(a, b))
    .map((r) => ({
      id: text(r.id),
      name: text(r.name),
      ...(optional(r.color) ? { color: optional(r.color) } : {}),
      ...(r.role === 'assistant' || r.role === 'secretary' ? { role: r.role } : {}),
      ...(r.assistant_specialty === 'general' || r.assistant_specialty === 'referente' || r.assistant_specialty === 'alternance'
        ? { assistantSpecialty: r.assistant_specialty }
        : {}),
      ...(Array.isArray(r.school_days) && r.school_days.length ? { schoolDays: r.school_days.map(Number) } : {}),
      contractType: text(r.contract_type),
      hireDate: text(r.hire_date),
      contractStart: text(r.contract_start),
      contractEnd: text(r.contract_end),
      weeklyHours: Number(r.weekly_hours) || 0,
      navigoPass: !!r.navigo_pass,
      notes: text(r.notes),
    }))

  const template: AppState['template'] = {}
  const days: AppState['days'] = {}
  for (const r of get('custom_days')) days[text(r.day)] = []
  const shifts = [...get('shifts')].sort(
    (a, b) => byText<Row>((r) => text(r.start_time))(a, b) || byText<Row>((r) => text(r.id))(a, b),
  )
  for (const r of shifts) {
    const shift: Shift = {
      id: text(r.shift_id),
      assistantId: text(r.assistant_id),
      dentistId: optional(r.dentist_id) ?? null,
      start: text(r.start_time),
      end: text(r.end_time),
      breakMin: Number(r.break_min) || 0,
      ...(optional(r.label) ? { label: optional(r.label) } : {}),
      ...(r.school ? { school: true } : {}),
    }
    if (r.weekday !== null && r.weekday !== undefined) (template[Number(r.weekday)] ??= []).push(shift)
    else (days[text(r.shift_date)] ??= []).push(shift)
  }

  const incidents: Incident[] = [...get('incidents')]
    .sort((a, b) => byText<Row>((r) => text(r.start_date))(a, b) || byText<Row>((r) => text(r.id))(a, b))
    .map((r) => ({
      id: text(r.id),
      assistantId: text(r.assistant_id),
      type: text(r.type) as IncidentType,
      startDate: text(r.start_date),
      endDate: text(r.end_date),
      minutes: r.minutes === null || r.minutes === undefined ? null : Number(r.minutes),
      ...(optional(r.absence_start_time) ? { absenceStartTime: optional(r.absence_start_time) } : {}),
      ...(optional(r.absence_end_time) ? { absenceEndTime: optional(r.absence_end_time) } : {}),
      note: text(r.note),
    }))

  const grouped = (name: TableDef['name'], group: string) => {
    const out: Record<string, string[]> = {}
    for (const r of get(name)) (out[text(r[group])] ??= []).push(text(r.assistant_id))
    return out
  }

  return {
    dentists,
    assistants,
    template,
    days,
    restDays: grouped('rest_days', 'day'),
    weekPeople: grouped('week_people', 'monday'),
    frozen: get('frozen_days').map((r) => text(r.day)).sort(),
    incidents,
    holidays: get('holidays').map((r) => ({ id: text(r.id), date: text(r.day), name: text(r.name) })),
    accountantEmail: text(get('settings').find((r) => r.key === 'accountant_email')?.value),
    patches: get('app_patches').map((r) => text(r.id)),
  }
}

export function diffRows(previous: Rows, next: Rows): Changes {
  const changes: Changes = {}
  for (const table of TABLES) {
    const before = previous[table.name]
    const after = next[table.name]
    const upserts: Row[] = []
    const deletes: Row[] = []
    for (const [key, row] of after) {
      const old = before.get(key)
      if (!old || JSON.stringify(old) !== JSON.stringify(row)) upserts.push(row)
    }
    for (const [key, row] of before) {
      if (!after.has(key)) deletes.push(Object.fromEntries(table.key.map((column) => [column, row[column]])))
    }
    changes[table.name] = { upserts, deletes }
  }
  return changes
}

export const hasChanges = (changes: Changes) =>
  Object.values(changes).some((c) => c.upserts.length > 0 || c.deletes.length > 0)

import { Workbook } from 'exceljs'
import type { AppState, Shift } from '../types'
import { INCIDENT_META, WEEKDAYS } from './meta'
import { tr } from '../i18n'

const MARKER = 'DENTAIRE_MORANGIS_BACKUP'
const VERSION = 1
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function checksum(text: string): string {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function chunks(text: string): string[] {
  const chars = Array.from(text)
  const result: string[] = []
  for (let i = 0; i < chars.length; i += 15000) result.push(chars.slice(i, i + 15000).join(''))
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

function validShift(value: unknown): boolean {
  return isRecord(value) && typeof value.id === 'string' && typeof value.assistantId === 'string' &&
    (value.dentistId === null || typeof value.dentistId === 'string') &&
    typeof value.start === 'string' && typeof value.end === 'string' &&
    typeof value.breakMin === 'number' && Number.isFinite(value.breakMin) &&
    (value.label === undefined || typeof value.label === 'string') &&
    (value.school === undefined || typeof value.school === 'boolean')
}

function validState(value: unknown): value is AppState {
  if (!isRecord(value) || !Array.isArray(value.dentists) || !Array.isArray(value.assistants) ||
    !isRecord(value.template) || !isRecord(value.days) || !Array.isArray(value.incidents) ||
    !Array.isArray(value.holidays)) return false
  const shiftLists = (record: Record<string, unknown>) =>
    Object.values(record).every((list) => Array.isArray(list) && list.every(validShift))
  const stringLists = (record: unknown) =>
    record === undefined || (isRecord(record) && Object.values(record).every(strings))
  return value.dentists.every((d: unknown) => isRecord(d) && typeof d.id === 'string' &&
      typeof d.name === 'string' && typeof d.color === 'string') &&
    value.assistants.every((a: unknown) => isRecord(a) && typeof a.id === 'string' &&
      typeof a.name === 'string' && typeof a.contractType === 'string' &&
      typeof a.hireDate === 'string' && typeof a.contractStart === 'string' &&
      typeof a.contractEnd === 'string' && typeof a.weeklyHours === 'number' &&
      Number.isFinite(a.weeklyHours) && typeof a.navigoPass === 'boolean' &&
      typeof a.notes === 'string' && (a.color === undefined || typeof a.color === 'string') &&
      (a.role === undefined || a.role === 'assistant' || a.role === 'secretary') &&
      (a.assistantSpecialty === undefined || ['general', 'referente', 'alternance'].includes(String(a.assistantSpecialty))) &&
      (a.schoolDays === undefined || (Array.isArray(a.schoolDays) &&
        a.schoolDays.every((day: unknown) => Number.isInteger(day) && Number(day) >= 0 && Number(day) <= 6)))) &&
    shiftLists(value.template) && shiftLists(value.days) &&
    value.incidents.every((i: unknown) => isRecord(i) && typeof i.id === 'string' &&
      typeof i.assistantId === 'string' && typeof i.type === 'string' &&
      ['late', 'less', 'extra', 'recovered', 'vacation', 'child', 'unpaid', 'sick', 'absence'].includes(i.type) &&
      typeof i.startDate === 'string' && typeof i.endDate === 'string' &&
      (i.minutes === null || (typeof i.minutes === 'number' && Number.isFinite(i.minutes))) &&
      typeof i.note === 'string' &&
      (i.absenceStartTime === undefined || typeof i.absenceStartTime === 'string') &&
      (i.absenceEndTime === undefined || typeof i.absenceEndTime === 'string')) &&
    value.holidays.every((h: unknown) => isRecord(h) && typeof h.id === 'string' &&
      typeof h.date === 'string' && typeof h.name === 'string') &&
    stringLists(value.restDays) && stringLists(value.weekPeople) &&
    (value.frozen === undefined || strings(value.frozen)) &&
    (value.patches === undefined || strings(value.patches)) &&
    (value.accountantEmail === undefined || typeof value.accountantEmail === 'string')
}

export async function makeExcelBackup(state: AppState): Promise<Blob> {
  if (!validState(state)) throw new Error('Invalid application data')
  const workbook = new Workbook()
  const info = workbook.addWorksheet('Information')
  info.addRow([tr('Sauvegarde complète de la clinique')])
  info.addRow([tr("Les feuilles de planning sont consultables, mais leurs modifications ne sont pas importées. La restauration utilise la copie interne au moment de l'export.")])
  info.addRow([tr('Ce fichier contient des données personnelles. Conservez-le dans un endroit sécurisé.')])
  info.addRow([tr("Les horaires fixes s'appliquent aux dates sans horaires particuliers. Les repos et incidents sont listés séparément.")])
  info.getColumn(1).width = 110
  info.getRow(2).alignment = { wrapText: true }
  info.getRow(2).height = 32

  const names = new Map(state.assistants.map((a) => [a.id, a.name]))
  const dentists = new Map(state.dentists.map((d) => [d.id, d.name]))
  const addSchedule = (name: string, rows: [string, Shift[]][], dated = false) => {
    const sheet = workbook.addWorksheet(name)
    sheet.addRow([tr('Jour'), tr('Personne'), tr('Arrivée'), tr('Départ'), tr('Pause (min)'), tr('Travaille avec'), tr('Tâche'), tr('Repos')])
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
    sheet.columns.forEach((column) => { column.width = 22 })
    for (const [day, shifts] of rows) {
      if (dated && shifts.length === 0)
        sheet.addRow([day, '', '', '', '', '', tr('Aucun créneau enregistré.')])
      for (const s of shifts) sheet.addRow([
        day, names.get(s.assistantId) ?? s.assistantId, s.start, s.end, s.breakMin,
        s.school ? tr('École') : dentists.get(s.dentistId ?? '') ?? '', s.label ?? '',
        dated && state.restDays?.[day]?.includes(s.assistantId) ? tr('Repos') : '',
      ])
    }
    sheet.getRow(1).font = { bold: true }
  }
  addSchedule('Horaires fixes', Object.entries(state.template)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([day, shifts]) => [WEEKDAYS[Number(day)] ?? day, shifts]))
  addSchedule('Horaires par date', Object.entries(state.days).sort(([a], [b]) => a.localeCompare(b)), true)

  const changes = workbook.addWorksheet('Incidents et repos')
  changes.addRow([tr('Date'), tr('Fin'), tr('Personne'), tr('Type'), tr('Durée (min)'), tr('Début'), tr('Fin horaire'), tr('Note')])
  changes.columns.forEach((column) => { column.width = 22 })
  changes.getRow(1).font = { bold: true }
  for (const incident of state.incidents) changes.addRow([
    incident.startDate, incident.endDate, names.get(incident.assistantId) ?? incident.assistantId,
    INCIDENT_META[incident.type].short, incident.minutes, incident.absenceStartTime ?? '', incident.absenceEndTime ?? '', incident.note,
  ])
  for (const [date, ids] of Object.entries(state.restDays ?? {}))
    for (const id of ids) changes.addRow([date, date, names.get(id) ?? id, tr('Repos')])

  const json = JSON.stringify(state)
  const parts = chunks(json)
  const data = workbook.addWorksheet('Sauvegarde')
  data.state = 'veryHidden'
  data.addRow([MARKER, VERSION, parts.length, checksum(json)])
  for (const part of parts) data.addRow([part])
  return new Blob([await workbook.xlsx.writeBuffer()], { type: MIME })
}

export async function readExcelBackup(file: File): Promise<AppState> {
  const workbook = new Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const sheet = workbook.getWorksheet('Sauvegarde')
  if (!sheet || sheet.getCell('A1').value !== MARKER || sheet.getCell('B1').value !== VERSION)
    throw new Error('Unrecognised backup format')
  const count = sheet.getCell('C1').value
  const expected = sheet.getCell('D1').value
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 10000 ||
    typeof expected !== 'string') throw new Error('Invalid backup header')
  const parts: string[] = []
  for (let i = 0; i < count; i++) {
    const part = sheet.getCell(i + 2, 1).value
    if (typeof part !== 'string') throw new Error('Incomplete backup')
    parts.push(part)
  }
  const json = parts.join('')
  if (checksum(json) !== expected) throw new Error('Backup checksum mismatch')
  const state: unknown = JSON.parse(json)
  if (!validState(state)) throw new Error('Invalid backup data')
  return state
}

import { Workbook, type Borders, type Cell, type Fill } from 'exceljs'
import { personRoleLabel } from './meta'
import { formatMonthlyHours, summaryEntries, type Sheet, type SummaryDateKind } from './monthly'
import { formatShort } from './dates'
import { fmtMin } from './time'
import { tr } from '../i18n'

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const NAVY = 'FF1F3A5F'
const ZEBRA = 'FFF7F9FC'
const GREEN_FILL = 'FFE3F4E8'
const GREEN_TEXT = 'FF1B7F3B'
const RED_FILL = 'FFFCE8E6'
const RED_TEXT = 'FFB3261E'
const GREY_TEXT = 'FF5B6573'

const DIFF_FORMAT = '+0.00;-0.00;"–"'
const DATE_FORMAT = 'dd/mm/yyyy'
const LINE_HEIGHT = 17

const thin = { style: 'thin' as const, color: { argb: 'FFC9D1DC' } }
const BORDER: Partial<Borders> = { top: thin, left: thin, bottom: thin, right: thin }
const solid = (argb: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })

const hours = (minutes: number) => Math.round((minutes / 60 + Number.EPSILON) * 100) / 100
const toDate = (iso: string) => {
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** Une ligne par date (« 03/11/2026 · 7h00 » quand la durée est demandée). */
function eventLines(sheet: Sheet, kind: SummaryDateKind, withHours: boolean): string[] {
  const absenceMinutes =
    kind === 'sick' ? new Map(sheet.absences.filter((a) => a.type === kind).map((a) => [a.date, a.minutes])) : null
  return summaryEntries(sheet, kind).map(({ date, minutes }) => {
    const duration = absenceMinutes ? absenceMinutes.get(date) ?? null : minutes
    return withHours && duration !== null ? `${formatShort(date)} · ${fmtMin(duration)}` : formatShort(date)
  })
}

/**
 * Jours où l'horaire réel diffère de l'horaire habituel, avec le signe : « 02/11/2026 : -1h30 » ou « 02/11/2026 : +2h00 ».
 * Les jours d'absence (maladie, absence, congés, férié) ont leur propre colonne et ne sont pas répétés ici.
 */
function scheduleLines(sheet: Sheet, sign: 1 | -1): string[] {
  return sheet.scheduleDifferences
    .filter((day) => Math.sign(day.diff) === sign && (day.came || day.rest))
    .map((day) => `${formatShort(day.date)} : ${sign > 0 ? '+' : '-'}${fmtMin(Math.abs(day.diff))}`)
}

/** Colonnes de dates : les fériés, congés et absences ne montrent que les dates ; heures en moins / en plus, le jour et la durée signée. */
const EVENT_COLUMNS: { label: () => string; lines: (sheet: Sheet) => string[] }[] = [
  { label: () => tr('Jours fériés'), lines: (s) => eventLines(s, 'holiday', false) },
  { label: () => tr('Congés payés'), lines: (s) => eventLines(s, 'vacation', false) },
  { label: () => tr('Enfant malade avec justificatif'), lines: (s) => eventLines(s, 'child', false) },
  { label: () => tr('Congés sans solde'), lines: (s) => eventLines(s, 'unpaid', false) },
  { label: () => tr('Arrêt maladie'), lines: (s) => eventLines(s, 'sick', true) },
  { label: () => tr('Absences'), lines: (s) => eventLines(s, 'absence', false) },
  { label: () => tr('Retards'), lines: (s) => eventLines(s, 'late', true) },
  { label: () => tr('Heures en moins'), lines: (s) => scheduleLines(s, -1) },
  { label: () => tr('Heures récupérées'), lines: (s) => eventLines(s, 'recovered', true) },
  { label: () => tr('Heures en plus'), lines: (s) => scheduleLines(s, 1) },
]

function colorDiff(cell: Cell, value: number) {
  if (value > 0) {
    cell.font = { bold: true, color: { argb: GREEN_TEXT } }
    cell.fill = solid(GREEN_FILL)
  } else if (value < 0) {
    cell.font = { bold: true, color: { argb: RED_TEXT } }
    cell.fill = solid(RED_FILL)
  }
}

/** Classeur Excel de la fiche mensuelle : une seule feuille de récapitulatif, lisible et prête à imprimer. */
export async function makeMonthlyExcel(sheets: Sheet[], monthLabel: string): Promise<Blob> {
  const workbook = new Workbook()
  workbook.creator = tr('Suivi des heures')
  workbook.created = new Date()
  const sheet = workbook.addWorksheet(tr('Récapitulatif'), { properties: { tabColor: { argb: NAVY } } })

  const fixed = [
    tr('Personne'), tr('Poste'), tr('Contrat'), tr('Heures par semaine'), tr('Début du contrat'), tr('Fin du contrat'), tr('Pass Navigo'),
  ]
  const headers = [...fixed, ...EVENT_COLUMNS.map((c) => c.label()), tr('Écart (h)'), tr('Écart (h min)')]
  const diffColumn = headers.length - 1
  const eventStart = fixed.length + 1

  sheet.mergeCells(1, 1, 1, headers.length)
  const titleCell = sheet.getCell(1, 1)
  titleCell.value = tr('Heures de {mois}', { mois: monthLabel })
  titleCell.font = { size: 18, bold: true, color: { argb: NAVY } }
  titleCell.alignment = { vertical: 'middle' }
  sheet.getRow(1).height = 30
  sheet.mergeCells(2, 1, 2, headers.length)
  const subtitle = sheet.getCell(2, 1)
  subtitle.value = tr('Cabinet dentaire · une ligne par date ; la durée est indiquée après la date quand elle compte')
  subtitle.font = { size: 11, italic: true, color: { argb: GREY_TEXT } }
  sheet.getRow(2).height = 20

  const header = sheet.getRow(4)
  header.values = headers
  header.height = 42
  header.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = solid(NAVY)
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    cell.border = BORDER
  })

  sheets.forEach((s, i) => {
    const columns = EVENT_COLUMNS.map((c) => c.lines(s))
    const row = sheet.addRow([
      s.person.name,
      personRoleLabel(s.person),
      tr(s.person.contractType),
      s.person.weeklyHours,
      toDate(s.person.contractStart),
      s.person.contractEnd ? toDate(s.person.contractEnd) : tr('Non renseignée'),
      s.person.navigoPass ? tr('Oui') : tr('Non'),
      ...columns.map((lines) => (lines.length > 0 ? lines.join('\n') : '–')),
      hours(s.diff),
      formatMonthlyHours(s.diff, true),
    ])
    const lineCount = Math.max(1, ...columns.map((lines) => lines.length))
    row.height = Math.max(26, lineCount * LINE_HEIGHT + 8)
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = BORDER
      cell.fill = solid(i % 2 === 0 ? 'FFFFFFFF' : ZEBRA)
      cell.alignment = {
        vertical: 'top',
        wrapText: true,
        horizontal: col >= 4 && col <= 7 ? 'center' : col >= eventStart && col < diffColumn ? 'left' : col >= diffColumn ? 'right' : 'left',
      }
    })
    row.getCell(1).font = { bold: true }
    row.getCell(5).numFmt = DATE_FORMAT
    row.getCell(6).numFmt = DATE_FORMAT
    row.getCell(diffColumn).numFmt = DIFF_FORMAT
    colorDiff(row.getCell(diffColumn), s.diff)
    colorDiff(row.getCell(diffColumn + 1), s.diff)
  })

  const widths = [24, 22, 14, 11, 14, 14, 10, 17, 17, 19, 17, 17, 17, 17, 17, 17, 17, 12, 13]
  widths.forEach((w, i) => { sheet.getColumn(i + 1).width = w })
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 4, showGridLines: false }]
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + sheets.length, column: headers.length } }

  const notesStart = sheet.rowCount + 2
  const notes = [
    tr('Écart = heures réalisées + jours fériés + congés payés − contrat du mois : positif = heures en plus, négatif = heures en moins.'),
    tr("Les congés sans solde, l'arrêt maladie et les absences sont déduits des heures réalisées."),
    tr('Contrat du mois = somme des contrats de chaque semaine du mois (heures par semaine du contrat × jours ouvrés ÷ 5).'),
  ]
  notes.forEach((text, i) => {
    sheet.mergeCells(notesStart + i, 1, notesStart + i, 12)
    const cell = sheet.getCell(notesStart + i, 1)
    cell.value = text
    cell.font = { italic: true, size: 10, color: { argb: GREY_TEXT } }
  })

  sheet.pageSetup = {
    orientation: 'landscape',
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  }
  return new Blob([await workbook.xlsx.writeBuffer()], { type: MIME })
}

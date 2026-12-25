import type { AppState } from '../types'
import { calcWeek, contractActive } from './calc'
import { addDays, formatShort } from './dates'
import { fmtDecimal } from './time'
import { buildSheet, logCsvRows, sheetsLog, toCsv } from './monthly'
import { tr } from '../i18n'

export function weekCsv(state: AppState, monday: string): string {
  const header = [
    tr('Semaine du'),
    tr('Au'),
    tr('Assistante'),
    tr('Contrat'),
    tr('Heures contrat/sem.'),
    tr('Prévues'),
    tr('Réalisées'),
    tr('Jours fériés'),
    tr('Congés payés'),
    tr('Enfant malade'),
    tr('Congé sans solde'),
    tr('Arrêt maladie'),
    tr('Absence'),
    tr('Retards'),
    tr('Heures en moins'),
    tr('Récupérées'),
    tr('Heures en plus'),
    tr('Écart vs contrat'),
  ]
  const end = addDays(monday, 6)
  const people = state.assistants.filter((a) => contractActive(a, monday, end))
  const rows = people.map((a) => {
    const { total: t } = calcWeek(state, a.id, monday)
    const contract = a.weeklyHours * 60
    return [
      formatShort(monday),
      formatShort(end),
      a.name,
      tr(a.contractType),
      String(a.weeklyHours).replace('.', ','),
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
      fmtDecimal(t.paid - contract),
    ]
  })
  const log = sheetsLog(
    people.map((a) => buildSheet(state, a, monday.slice(0, 7), { from: monday, to: end })),
  )
  return toCsv([header, ...rows, [], [tr('SUIVI DE LA SEMAINE')], ...logCsvRows(log)])
}

export function download(filename: string, content: string, mime: string) {
  const blob = new Blob(['\ufeff' + content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

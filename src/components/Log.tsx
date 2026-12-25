import { LOG_LABEL, type LogEntry, type LogKind } from '../lib/monthly'
import { fromIso } from '../lib/dates'
import { fmtMin } from '../lib/time'
import { WEEKDAYS } from '../lib/meta'
import { tr } from '../i18n'

const BADGE: Record<LogKind, string> = {
  vacation: 'inc-vacation',
  child: 'inc-child',
  unpaid: 'inc-unpaid',
  sick: 'inc-sick',
  absence: 'inc-absence',
  holiday: 'holiday',
  late: 'inc-late',
  less: 'inc-less',
  recovered: 'inc-recovered',
  extra: 'inc-extra',
  change: 'custom',
}

const dayText = (date: string) => {
  const d = fromIso(date)
  return `${WEEKDAYS[(d.getDay() + 6) % 7].slice(0, 3)} ${d.getDate()}/${d.getMonth() + 1}`
}

/** Suivi chronologique : ce qui s'est passé chaque jour et avec quel horaire. */
export function LogTable({ entries }: { entries: LogEntry[] }) {
  if (entries.length === 0) return <p className="empty">{tr("Aucune absence, aucun retard ni changement d'horaire sur cette période.")}</p>
  return (
    <div className="card table-wrap">
      <table className="log lines auto">
        <thead>
          <tr>
            <th>{tr('Date')}</th>
            <th>{tr('Personne')}</th>
            <th>{tr('Événement')}</th>
            <th className="num">{tr('Durée')}</th>
            <th>{tr('Horaire')}</th>
            <th>{tr('Détail')}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={`${e.date}-${e.personId}-${e.kind}-${i}`}>
              <td className="nowrap strong">{dayText(e.date)}</td>
              <td className="nowrap">{e.person}</td>
              <td className="nowrap">
                <span className={`badge ${BADGE[e.kind]}`}>{LOG_LABEL[e.kind]}</span>
              </td>
              <td className="num">{e.minutes === null ? '–' : fmtMin(e.minutes)}</td>
              <td>{e.schedule || '–'}</td>
              <td>{e.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

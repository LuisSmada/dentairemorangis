import { useState } from 'react'
import type { AppState, Incident, IncidentType, Update } from '../types'
import { INCIDENT_META } from '../lib/meta'
import { addDays, formatShort, today } from '../lib/dates'
import { contractActive } from '../lib/calc'
import { fmtMin } from '../lib/time'
import { assistantColor } from '../lib/meta'
import { IncidentForm } from './IncidentForm'
import { useCodeGate } from './CodeGate'
import { tr, locale } from '../i18n'

const monthStartOf = (ym: string) => `${ym}-01`

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const monthEndOf = (ym: string) => addDays(monthStartOf(shiftMonth(ym, 1)), -1)

type Editing = { incident: Incident | null; defaults?: { assistantId?: string; date?: string; type?: IncidentType } }

export function Delays({ state, update }: { state: AppState; update: Update }) {
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [editing, setEditing] = useState<Editing | null>(null)
  const { guard, gate } = useCodeGate()

  const from = monthStartOf(month)
  const to = monthEndOf(month)
  const monthLabel = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).toLocaleDateString(locale(), {
    month: 'long',
    year: 'numeric',
  })

  const sum = (assistantId: string, type: IncidentType, inMonth: boolean) =>
    state.incidents
      .filter(
        (i) =>
          i.assistantId === assistantId &&
          i.type === type &&
          (inMonth ? i.startDate >= from && i.startDate <= to : i.startDate < from),
      )
      .reduce((s, i) => s + (i.minutes ?? 0), 0)

  const rows = state.assistants
    .filter((a) => contractActive(a, from, to))
    .map((a) => {
      const before =
        sum(a.id, 'late', false) + sum(a.id, 'less', false) - sum(a.id, 'recovered', false)
      const late = sum(a.id, 'late', true)
      const less = sum(a.id, 'less', true)
      const recovered = sum(a.id, 'recovered', true)
      const extra = sum(a.id, 'extra', true)
      return { a, before, late, less, recovered, extra, pending: before + late + less - recovered }
    })

  const names = new Map(state.assistants.map((a) => [a.id, a.name]))
  const events = state.incidents
    .filter(
      (i) =>
        (i.type === 'late' || i.type === 'less' || i.type === 'recovered' || i.type === 'extra') &&
        i.startDate >= from &&
        i.startDate <= to,
    )
    .sort((x, y) => x.startDate.localeCompare(y.startDate))

  const pendingCell = (m: number) =>
    m > 0 ? (
      <span className="neg">{tr('Doit {duree}', { duree: fmtMin(m) })}</span>
    ) : m < 0 ? (
      <span className="pos">{tr('En sa faveur {duree}', { duree: fmtMin(-m) })}</span>
    ) : (
      <span className="pos">{tr('À jour')}</span>
    )

  return (
    <section>
      <div className="toolbar">
        <div className="week-nav">
          <button type="button" className="btn" aria-label={tr('Mois précédent')} onClick={() => setMonth(shiftMonth(month, -1))}>
            ◀
          </button>
          <div className="week-label">
            <strong className="cap">{monthLabel}</strong>
          </div>
          <button type="button" className="btn" aria-label={tr('Mois suivant')} onClick={() => setMonth(shiftMonth(month, 1))}>
            ▶
          </button>
          <button type="button" className="btn" onClick={() => setMonth(today().slice(0, 7))}>
            {tr('Ce mois-ci')}
          </button>
        </div>
      </div>

      <p className="note">
        {tr(
          'Notez avec leur date les retards, les heures en moins (départ anticipé, journée plus courte), les heures récupérées et les heures en plus ; vous pouvez saisir des heures ou des minutes (1h30, 45min). « Reste dû » correspond à ce que chaque personne doit encore : le solde précédent plus les retards et les heures en moins du mois, moins les heures récupérées. Les heures en plus sont comptées à part.',
        )}
      </p>
      <p className="note">{tr('Pour corriger ou supprimer un retard, utilisez les boutons du détail du mois ci-dessous.')}</p>

      {rows.length === 0 ? (
        <p className="empty">{tr('Aucune personne sous contrat ce mois-ci.')}</p>
      ) : (
        <div className="card table-wrap">
          <table className="lines">
            <colgroup>
              <col style={{ width: '12%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '26%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>{tr('Personne')}</th>
                <th className="num">{tr('Solde précédent')}</th>
                <th className="num">{tr('Retards')}</th>
                <th className="num">{tr('Heures en moins')}</th>
                <th className="num">{tr('Récupérées')}</th>
                <th className="num">{tr('Heures en plus')}</th>
                <th className="num">{tr('Reste dû')}</th>
                <th>{tr('Ajouter')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ a, before, late, less, recovered, extra, pending }) => (
                <tr key={a.id}>
                  <td>
                    <span className="dot" style={{ background: assistantColor(state.assistants, a.id) }} />{' '}
                    <strong>{a.name}</strong>
                  </td>
                  <td className="num">{before === 0 ? '–' : fmtMin(before)}</td>
                  <td className="num">{late === 0 ? '–' : fmtMin(late)}</td>
                  <td className="num">{less === 0 ? '–' : fmtMin(less)}</td>
                  <td className="num">{recovered === 0 ? '–' : fmtMin(recovered)}</td>
                  <td className="num">{extra === 0 ? '–' : fmtMin(extra)}</td>
                  <td className="num">{pendingCell(pending)}</td>
                  <td>
                    <div className="btn-grid">
                      {(
                        [
                          ['late', tr('+ Retard')],
                          ['less', tr('+ Heures en moins')],
                          ['recovered', tr('+ Récupération')],
                          ['extra', tr('+ Heures en plus')],
                        ] as const
                      ).map(([type, label]) => (
                        <button
                          key={type}
                          type="button"
                          className="btn small"
                          onClick={() =>
                            setEditing({ incident: null, defaults: { assistantId: a.id, type } })
                          }
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="section-title">{tr('Détail du mois')}</h2>
      {events.length === 0 ? (
        <p className="empty">{tr('Aucun retard, heure en moins, récupération ni heure en plus ce mois-ci.')}</p>
      ) : (
        <div className="card table-wrap">
          <table className="lines">
            <colgroup>
              <col style={{ width: '14%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '18%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>{tr('Date')}</th>
                <th>{tr('Personne')}</th>
                <th>{tr('Type')}</th>
                <th className="num">{tr('Durée')}</th>
                <th>{tr('Note')}</th>
                <th>{tr('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {events.map((i) => (
                <tr key={i.id}>
                  <td>{formatShort(i.startDate)}</td>
                  <td>{names.get(i.assistantId) ?? '?'}</td>
                  <td>
                    <span className={`badge inc-${i.type}`}>{INCIDENT_META[i.type].short}</span>
                  </td>
                  <td className="num">{fmtMin(i.minutes ?? 0)}</td>
                  <td>{i.note}</td>
                  <td className="incident-actions">
                    <button type="button" className="btn small" onClick={() => setEditing({ incident: i })}>
                      {tr('Modifier')}
                    </button>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => {
                        if (confirm(tr('Supprimer cet enregistrement ?')))
                          guard(() => update((s) => ({ ...s, incidents: s.incidents.filter((x) => x.id !== i.id) })))
                      }}
                    >
                      {tr('Supprimer')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <IncidentForm
          state={state}
          incident={editing.incident}
          defaults={editing.defaults}
          onClose={() => setEditing(null)}
          onSave={(inc) => {
            update((s) => ({
              ...s,
              incidents: s.incidents.some((x) => x.id === inc.id)
                ? s.incidents.map((x) => (x.id === inc.id ? inc : x))
                : [...s.incidents, inc],
            }))
            setEditing(null)
          }}
        />
      )}
      {gate}
    </section>
  )
}

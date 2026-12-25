import { useState } from 'react'
import type { AppState, Incident, IncidentType, Update } from '../types'
import { INCIDENT_META, INCIDENT_ORDER } from '../lib/meta'
import { fmtMin, timeRange } from '../lib/time'
import { formatShort } from '../lib/dates'
import { officialHolidays } from '../lib/calc'
import { uid } from '../lib/ops'
import { IncidentForm } from './IncidentForm'
import { useCodeGate } from './CodeGate'
import { IconTrash } from './ui'
import { tr } from '../i18n'

export function Incidents({ state, update }: { state: AppState; update: Update }) {
  const [editing, setEditing] = useState<Incident | 'new' | null>(null)
  const { guard, gate } = useCodeGate()
  const [assistantFilter, setAssistantFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState<IncidentType | ''>('')
  const [holidayDate, setHolidayDate] = useState('')
  const [holidayName, setHolidayName] = useState('')
  const [year, setYear] = useState(new Date().getFullYear())

  const names = new Map(state.assistants.map((a) => [a.id, a.name]))
  const list = state.incidents
    .filter((i) => !assistantFilter || i.assistantId === assistantFilter)
    .filter((i) => !typeFilter || i.type === typeFilter)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
  const byDate = new Map(officialHolidays(year).map((h) => [h.date, h]))
  for (const h of state.holidays) if (h.date.startsWith(`${year}-`)) byDate.set(h.date, h)
  const holidays = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))

  const addHoliday = () => {
    if (!holidayDate || !holidayName.trim()) return
    update((s) =>
      s.holidays.some((h) => h.date === holidayDate)
        ? s
        : { ...s, holidays: [...s.holidays, { id: uid(), date: holidayDate, name: holidayName.trim() }] },
    )
    setHolidayDate('')
    setHolidayName('')
  }

  return (
    <section className="two-col">
      <div className="card">
        <div className="card-head">
          <h2>{tr('Incidents')}</h2>
          <button
            type="button"
            className="btn primary"
            disabled={state.assistants.length === 0}
            onClick={() => setEditing('new')}
          >
            {tr('+ Ajouter un incident')}
          </button>
        </div>
        <div className="toolbar sub">
          <select value={assistantFilter} onChange={(e) => setAssistantFilter(e.target.value)}>
            <option value="">{tr('Toutes les personnes')}</option>
            {state.assistants.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as IncidentType | '')}>
            <option value="">{tr('Tous les types')}</option>
            {INCIDENT_ORDER.map((t) => (
              <option key={t} value={t}>
                {INCIDENT_META[t].label}
              </option>
            ))}
          </select>
        </div>
        {list.length === 0 ? (
          <p className="empty">{tr('Aucun incident enregistré.')}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr('Personne')}</th>
                  <th>{tr('Type')}</th>
                  <th>{tr('Date')}</th>
                  <th>{tr('Durée')}</th>
                  <th>{tr('Note')}</th>
                  <th>{tr('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td>{names.get(i.assistantId) ?? '?'}</td>
                    <td>
                      <span className={`badge inc-${i.type}`}>{INCIDENT_META[i.type].short}</span>
                    </td>
                    <td>
                      {formatShort(i.startDate)}
                      {i.endDate !== i.startDate && ` → ${formatShort(i.endDate)}`}
                    </td>
                    <td>{timeRange(i.absenceStartTime, i.absenceEndTime) ? tr('Selon le jour') : i.minutes != null ? fmtMin(i.minutes) : tr('Journée complète')}</td>
                    <td>{[timeRange(i.absenceStartTime, i.absenceEndTime), i.note].filter(Boolean).join(' · ')}</td>
                    <td className="incident-actions">
                      <button type="button" className="btn small" onClick={() => setEditing(i)}>
                        {tr('Modifier')}
                      </button>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => {
                          if (confirm(tr('Supprimer cet incident ?')))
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
      </div>

      <div className="card">
        <div className="card-head">
          <h2>{tr('Jours fériés')}</h2>
        </div>
        <p className="note">
          {tr(
            "Les jours fériés officiels en France s'appliquent automatiquement. Un jour férié, les heures prévues sont comptées comme « Jour férié » (payées, non travaillées). Vous pouvez ajouter ici vos propres jours, comme une fermeture du cabinet.",
          )}
        </p>
        <div className="toolbar sub">
          <button type="button" className="btn" aria-label={tr('Année précédente')} onClick={() => setYear(year - 1)}>
            ◀
          </button>
          <strong className="year-label">{year}</strong>
          <button type="button" className="btn" aria-label={tr('Année suivante')} onClick={() => setYear(year + 1)}>
            ▶
          </button>
        </div>
        <form
          className="toolbar sub"
          onSubmit={(e) => {
            e.preventDefault()
            addHoliday()
          }}
        >
          <input type="date" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} />
          <input
            placeholder={tr('Nom (p. ex. fermeture du cabinet)')}
            value={holidayName}
            onChange={(e) => setHolidayName(e.target.value)}
          />
          <button type="submit" className="btn">
            {tr('Ajouter')}
          </button>
        </form>
        <ul className="plain-list">
          {holidays.map((h) => {
            const official = h.id.startsWith('official-')
            return (
              <li key={h.id}>
                <span>
                  <strong>{formatShort(h.date)}</strong> · {h.name}
                  {official && <span className="badge">{tr('Officiel')}</span>}
                </span>
                {!official && (
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={tr('Supprimer le jour férié')}
                    onClick={() => update((s) => ({ ...s, holidays: s.holidays.filter((x) => x.id !== h.id) }))}
                  >
                    <IconTrash />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </div>

      {editing && (
        <IncidentForm
          state={state}
          incident={editing === 'new' ? null : editing}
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

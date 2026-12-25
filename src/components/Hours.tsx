import { useState } from 'react'
import type { AppState, IncidentType, Update } from '../types'
import { INCIDENT_META, SCHOOL_MINUTES, STATUS_LABEL, WEEKDAYS, assistantColor, readableOn, tint } from '../lib/meta'
import {
  addTotals,
  calcWeek,
  contractActive,
  dayStatus,
  effectiveShifts,
  emptyTotals,
  holidayOn,
  incidentsOn,
  shiftsMinutes,
} from '../lib/calc'
import { addDays, fromIso, mondayOf, today } from '../lib/dates'
import { download, weekCsv } from '../lib/export'
import { fmtMin, fmtOrDash, timeRange, toMin } from '../lib/time'
import { IncidentForm } from './IncidentForm'
import { LogTable } from './Log'
import { buildSheet, sheetsLog } from '../lib/monthly'
import { IconPlus, WeekNav } from './ui'
import { tr, locale } from '../i18n'
import { orderedAssistants } from '../lib/order'

export function Hours({ state, update, readOnly = false }: { state: AppState; update: Update; readOnly?: boolean }) {
  const [monday, setMonday] = useState(() => mondayOf(today()))
  const [adding, setAdding] = useState<{ assistantId?: string; date?: string; type?: IncidentType } | null>(null)

  const end = addDays(monday, 6)
  const rows = orderedAssistants(state.assistants)
    .filter((a) => contractActive(a, monday, end) || (state.weekPeople?.[monday] ?? []).includes(a.id))
    .map((a) => ({ a, color: assistantColor(state.assistants, a.id), ...calcWeek(state, a.id, monday) }))
  const grand = rows.reduce((acc, r) => addTotals(acc, r.total), emptyTotals())
  const contractTotal = rows.reduce((s, r) => s + r.a.weeklyHours * 60, 0)
  const weekSheets = rows.map((r) => buildSheet(state, r.a, monday.slice(0, 7), { from: monday, to: end }))

  const dayIndexes = [0, 1, 2, 3, 4, 5, 6].filter(
    (i) => i < 5 || rows.some((r) => r.days[i].totals.planned > 0 || r.days[i].totals.worked !== 0),
  )

  const diffText = (m: number) => (m === 0 ? '–' : (m > 0 ? '+' : '') + fmtMin(m))
  const diffClass = (m: number) => (m > 0 ? 'pos' : m < 0 ? 'neg' : '')

  return (
    <section>
      <div className="toolbar">
        <WeekNav monday={monday} onChange={setMonday} />
        <div className="spacer" />
        {!readOnly && (
          <>
            <button
              type="button"
              className="btn"
              disabled={state.assistants.length === 0}
              onClick={() => setAdding({ type: 'extra' })}
            >
              {tr('+ Heures en plus')}
            </button>
            <button type="button" className="btn" disabled={state.assistants.length === 0} onClick={() => setAdding({})}>
              {tr('+ Incident')}
            </button>
          </>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => download(`heures-semaine-${monday}.csv`, weekCsv(state, monday), 'text/csv')}
        >
          {tr('Exporter en CSV (comptable)')}
        </button>
        <button type="button" className="btn" onClick={() => window.print()}>
          {tr('Imprimer')}
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="empty">
          {tr("Aucune assistante n'a de contrat cette semaine. Ajoute-les dans l'onglet")} <strong>{tr('Équipe')}</strong>.
        </p>
      ) : (
        <>
          <div className="card table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th className="day-col">{tr('Jour')}</th>
                  {rows.map(({ a, color }) => (
                    <th
                      key={a.id}
                      className="assistant-head"
                      style={{ background: color, color: readableOn(color) }}
                    >
                      {a.name}
                      {a.role === 'secretary' && <div className="sub role">{tr('Secrétaire')}</div>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dayIndexes.map((i) => {
                  const date = addDays(monday, i)
                  const holiday = holidayOn(state, date)
                  return (
                    <tr key={date} className={`${holiday ? 'is-holiday' : ''}${date === today() ? ' is-today' : ''}`}>
                      <th scope="row" className="day-cell">
                        <div className="day-name">{WEEKDAYS[i]}</div>
                        <div className="sub">
                          {fromIso(date).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}
                        </div>
                        {holiday && <span className="badge holiday">{tr('Férié')} · {holiday.name}</span>}
                      </th>
                      {rows.map(({ a, color, days }) => {
                        const t = days[i].totals
                        const rawStatus = dayStatus(state, a.id, date)
                        // Un jour de repos avec heures supplémentaires s'affiche comme un jour travaillé
                        const status = rawStatus === 'rest' && t.worked !== 0 ? null : rawStatus
                        const shifts = effectiveShifts(state, date)
                          .filter((s) => s.assistantId === a.id)
                          .sort((x, y) => toMin(x.start) - toMin(y.start))
                        const fixed = (state.template[i] ?? []).filter((s) => s.assistantId === a.id)
                        const baseline = fixed.length
                          ? shiftsMinutes(fixed)
                          : a.schoolDays?.includes(i) ? SCHOOL_MINUTES : 0
                        const incs = incidentsOn(state, a.id, date).filter(
                          (i) => !(status && (i.type === 'vacation' || i.type === 'child' || i.type === 'unpaid')),
                        )
                        const statusHours =
                          status === 'holiday'
                            ? t.festivo
                            : status === 'vacation'
                              ? t.vacation
                              : status === 'child'
                                ? t.child
                                : status === 'unpaid'
                                ? t.unpaid
                                : status === 'school'
                                  ? t.worked
                                  : 0
                        return (
                          <td
                            key={a.id}
                            className={`slot${status ? ` st-${status}` : ''}`}
                            style={!status && (t.planned > 0 || t.worked > 0) ? { background: tint(color) } : undefined}
                          >
                            {status ? (
                              <div className="status-label">
                                {STATUS_LABEL[status]}
                                {statusHours > 0 && <div className="status-hours">{fmtMin(statusHours)}</div>}
                                {status === 'unpaid' && <div className="status-hours">{tr('Réalisées : {hours}', { hours: fmtMin(t.worked) })}</div>}
                              </div>
                            ) : (
                              <>
                                {shifts.map((s) => (
                                  <div key={s.id} className="sub">
                                    {s.start}–{s.end}
                                  </div>
                                ))}
                                <div className={`cell-hours ${diffClass(t.worked - baseline)}`}>{fmtOrDash(t.worked)}</div>
                              </>
                            )}
                            {incs.map((inc) => (
                              <span key={inc.id} className={`badge inc-${inc.type}`}>
                                {INCIDENT_META[inc.type].short}
                                {timeRange(inc.absenceStartTime, inc.absenceEndTime) && ` ${timeRange(inc.absenceStartTime, inc.absenceEndTime)}`}
                                {inc.minutes != null && !timeRange(inc.absenceStartTime, inc.absenceEndTime) && ` ${fmtMin(inc.minutes)}`}
                              </span>
                            ))}
                            {!readOnly && (
                              <button
                                type="button"
                                className="add-cell"
                                aria-label={tr('Ajouter un incident à {name}', { name: a.name })}
                                onClick={() => setAdding({ assistantId: a.id, date })}
                              >
                                <IconPlus />
                              </button>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="total-main">
                  <th>{tr('Heures réalisées')}</th>
                  {rows.map(({ a, color, total }) => (
                    <td key={a.id} className={`total-cell ${diffClass(total.paid - a.weeklyHours * 60)}`} style={{ borderTop: `3px solid ${color}` }}>
                      <strong>{fmtMin(total.worked)}</strong>
                    </td>
                  ))}
                </tr>
                <tr>
                                    <th>{tr('Contrat')}</th>
                  {rows.map(({ a }) => (
                    <td key={a.id} className="total-cell">
                      {a.weeklyHours}h
                    </td>
                  ))}
                </tr>
                <tr>
                  <th>{tr('Écart')}</th>
                  {rows.map(({ a, total }) => {
                    const d = total.paid - a.weeklyHours * 60
                    return (
                      <td key={a.id} className={`total-cell ${diffClass(d)}`}>
                        {diffText(d)}
                      </td>
                    )
                  })}
                </tr>
              </tfoot>
            </table>
          </div>

          <h2 className="section-title">{tr('Détail pour la comptable')}</h2>
          <div className="card table-wrap">
            <table className="hours">
              <thead>
                <tr>
                  <th>{tr('Assistante')}</th>
                  <th>{tr('Contrat')}</th>
                  <th>{tr('Prévues')}</th>
                  <th>{tr('Réalisées')}</th>
                  <th>{tr('Férié')}</th>
                  <th>{tr('Congés payés')}</th>
                  <th>{tr('Enfant malade')}</th>
                  <th>{tr('Sans solde')}</th>
                  <th>{tr('Arrêt maladie')}</th>
                  <th>{tr('Absence')}</th>
                  <th>{tr('Retards')}</th>
                  <th>{tr('H. en moins')}</th>
                  <th>{tr('Récup.')}</th>
                  <th>{tr('En plus')}</th>
                  <th>{tr('Écart contrat')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ a, color, total: t }) => {
                  const d = t.paid - a.weeklyHours * 60
                  return (
                    <tr key={a.id}>
                      <td>
                        <span className="dot" style={{ background: color }} /> <strong>{a.name}</strong>
                        <div className="sub">{tr(a.contractType)}</div>
                      </td>
                      <td className="num">{a.weeklyHours}h</td>
                      <td className="num">{fmtOrDash(t.planned)}</td>
                      <td className="num strong">{fmtOrDash(t.worked)}</td>
                      <td className="num">{fmtOrDash(t.festivo)}</td>
                      <td className="num">{fmtOrDash(t.vacation)}</td>
                      <td className="num">{fmtOrDash(t.child)}</td>
                      <td className="num">{fmtOrDash(t.unpaid)}</td>
                      <td className="num">{fmtOrDash(t.sick)}</td>
                      <td className="num">{fmtOrDash(t.absence)}</td>
                      <td className="num">{fmtOrDash(t.late)}</td>
                      <td className="num">{fmtOrDash(t.less)}</td>
                      <td className="num">{fmtOrDash(t.recovered)}</td>
                      <td className="num">{fmtOrDash(t.extra)}</td>
                      <td className={`num ${diffClass(d)}`}>{diffText(d)}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>{tr('Total')}</td>
                  <td className="num">{fmtMin(contractTotal)}</td>
                  <td className="num">{fmtOrDash(grand.planned)}</td>
                  <td className="num">{fmtOrDash(grand.worked)}</td>
                  <td className="num">{fmtOrDash(grand.festivo)}</td>
                  <td className="num">{fmtOrDash(grand.vacation)}</td>
                  <td className="num">{fmtOrDash(grand.child)}</td>
                  <td className="num">{fmtOrDash(grand.unpaid)}</td>
                  <td className="num">{fmtOrDash(grand.sick)}</td>
                  <td className="num">{fmtOrDash(grand.absence)}</td>
                  <td className="num">{fmtOrDash(grand.late)}</td>
                  <td className="num">{fmtOrDash(grand.less)}</td>
                  <td className="num">{fmtOrDash(grand.recovered)}</td>
                  <td className="num">{fmtOrDash(grand.extra)}</td>
                  <td className={`num ${diffClass(grand.paid - contractTotal)}`}>{diffText(grand.paid - contractTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <h2 className="section-title">{tr('Suivi de la semaine')}</h2>
          <LogTable entries={sheetsLog(weekSheets)} />
        </>
      )}

      <p className="note">
        <strong>{tr('Heures réalisées')}</strong>{' '}
        {tr('= prévues − férié − absences − retards − heures en moins + heures récupérées + heures en plus.')}{' '}
        <strong>{tr('Écart contrat')}</strong>{' '}
        {tr('= réalisées + férié + congés payés + enfant malade − heures du contrat. Le « + » de chaque case ajoute un incident ce jour-là.')}
        {' '}{tr('Couleur du total : comparaison au contrat, en incluant les congés payés et les jours fériés.')}
        {' '}{tr("Couleur par jour : comparaison aux horaires fixes actuels.")}
      </p>

      {adding && (
        <IncidentForm
          state={state}
          incident={null}
          defaults={adding}
          onClose={() => setAdding(null)}
          onSave={(inc) => {
            update((s) => ({ ...s, incidents: [...s.incidents, inc] }))
            setAdding(null)
          }}
        />
      )}
    </section>
  )
}

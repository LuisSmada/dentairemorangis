import { useState } from 'react'
import type { AppState, Assistant, Incident, Shift, Target, Update } from '../types'
import { INCIDENT_META, SCHOOL_HOURS_TEXT, SCHOOL_MINUTES, STATUS_LABEL, WEEKDAYS, assistantColor, readableOn, tint } from '../lib/meta'
import { addDays, formatDay, fromIso, mondayOf, today, weekDates, weekdayIndex } from '../lib/dates'
import { fmtMin, timeRange, toMin } from '../lib/time'
import { calcDay, calcWeek, contractActive, dayStatus, holidayOn, incidentsOn, isRestOverride, isSchoolDay, scheduledShifts, shiftMinutes, shiftTimesWithoutAbsences, shiftsMinutes, timedAbsenceNeedsManual, type DayStatus } from '../lib/calc'
import { copyWeek, getShifts, removeShift, resetDay, resetWeek, setRestDay, uid, upsertShift } from '../lib/ops'
import { IconClose, IconPlus, Modal, WeekNav } from './ui'
import { AddPerson } from './AddPerson'
import { tr, locale } from '../i18n'
import { orderedAssistants } from '../lib/order'
import { plain } from '../lib/schedules'
import { IncidentForm } from './IncidentForm'
import { useCodeGate } from './CodeGate'

interface Slot {
  key: string
  label: string
  dateLabel: string
  weekday: number
  target: Target
}

function buildSlots(mode: 'week' | 'template', monday: string): Slot[] {
  if (mode === 'week') {
    return weekDates(monday).map((date) => ({
      key: date,
      label: formatDay(date),
      dateLabel: fromIso(date).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }),
      weekday: weekdayIndex(date),
      target: { kind: 'date', date },
    }))
  }
  return WEEKDAYS.map((name, weekday) => ({
    key: String(weekday),
    label: name,
    dateLabel: '',
    weekday,
    target: { kind: 'weekday', weekday },
  }))
}

export function Planning({ state, update, excelBusy, onExportExcel, onImportExcel }: {
  state: AppState
  update: Update
  excelBusy: boolean
  onExportExcel: () => void
  onImportExcel: () => void
}) {
  const [mode, setMode] = useState<'week' | 'template'>('week')
  const { guard, gate } = useCodeGate()
  const [monday, setMonday] = useState(() => mondayOf(today()))
  const [showWeekend, setShowWeekend] = useState(false)
  const [addingPerson, setAddingPerson] = useState(false)
  const [incidentFor, setIncidentFor] = useState<{ assistantId: string; date: string; incident: Incident | null } | null>(null)
  const [managing, setManaging] = useState<{ assistantId: string; date: string } | null>(null)
  const [editing, setEditing] = useState<{
    slotKey: string
    assistantId?: string
    shift: Shift | null
  } | null>(null)

  const slots = buildSlots(mode, monday)
  const end = addDays(monday, 6)
  const dentistById = new Map(state.dentists.map((d) => [d.id, d]))
  const frozen = new Set(state.frozen ?? [])

  const hasAnything = (slot: Slot) => getShifts(state, slot.target).length > 0
  const visible = slots.filter((s) => s.weekday < 5 || showWeekend || hasAnything(s))

  const forcedIds = new Set(state.weekPeople?.[monday] ?? [])
  const columns =
    mode === 'template'
      ? orderedAssistants(state.assistants)
      : orderedAssistants(state.assistants).filter(
          (a) =>
            forcedIds.has(a.id) ||
            contractActive(a, monday, end) ||
            slots.some((s) => getShifts(state, s.target).some((x) => x.assistantId === a.id)),
        )
  const weeklyTotals = mode === 'week' ? columns.map((a) => ({ a, total: calcWeek(state, a.id, monday).total })) : []

  const plannedOf = (assistant: Assistant) =>
    slots.reduce((sum, s) => {
      const mine = getShifts(state, s.target).filter((x) => x.assistantId === assistant.id)
      if (mine.length) return sum + shiftsMinutes(mine)
      const school =
        s.target.kind === 'date'
          ? isSchoolDay(state, assistant.id, s.target.date)
          : (assistant.schoolDays?.includes(s.weekday) ?? false)
      return sum + (school ? SCHOOL_MINUTES : 0)
    }, 0)

  const changeRestDay = (assistantId: string, date: string, rest: boolean) => {
    if (rest && incidentsOn(state, assistantId, date).length &&
      !confirm(tr("Des incidents existent ce jour-là. Le repos peut modifier leur calcul, notamment pour les congés. Continuer ?"))) return
    update((s) => setRestDay(s, date, assistantId, rest))
  }

  return (
    <section>
      <div className="toolbar">
        <div className="segmented" role="tablist">
          <button type="button" className={mode === 'week' ? 'active' : ''} onClick={() => setMode('week')}>
            {tr('Semaine précise')}
          </button>
          <button
            type="button"
            className={mode === 'template' ? 'active' : ''}
            onClick={() => setMode('template')}
          >
            {tr('Horaires fixes')}
          </button>
        </div>
        {mode === 'week' && <WeekNav monday={monday} onChange={setMonday} />}
        <div className="spacer" />
        <button type="button" className="btn" disabled={excelBusy} onClick={onExportExcel}>
          {tr('Exporter la sauvegarde Excel')}
        </button>
        <button type="button" className="btn" disabled={excelBusy} onClick={onImportExcel}>
          {tr('Restaurer la sauvegarde Excel')}
        </button>
        <label className="check">
          <input type="checkbox" checked={showWeekend} onChange={(e) => setShowWeekend(e.target.checked)} />
          {tr('Afficher le week-end')}
        </label>
        {mode === 'week' && (
          <>
            <button
              type="button"
              className="btn"
              onClick={() => update((s) => copyWeek(s, addDays(monday, -7), monday))}
            >
              {tr('Copier la semaine précédente')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (confirm(tr('Revenir aux horaires fixes pour tous les jours de cette semaine ?')))
                  update((s) => resetWeek(s, monday))
              }}
            >
              {tr('Rétablir les horaires fixes')}
            </button>
          </>
        )}
      </div>

      {mode === 'template' ? (
        <p className="note">
          {tr(
            "Ce sont les horaires fixes de chaque personne. Ils s'appliquent à toutes les semaines à partir de la semaine actuelle ; les semaines précédentes restent telles quelles. Pour modifier une seule semaine, utilise « Semaine précise ».",
          )}
        </p>
      ) : (
        <p className="note">
          {tr(
            "Les modifications faites sur cette semaine ne concernent que cette semaine et sont enregistrées ; les horaires fixes ne changent pas. Les jours modifiés portent l'étiquette « Modifié ».",
          )}
        </p>
      )}
      {mode === 'week' && <p className="note">{tr("Les heures réalisées sont calculées d'après le planning, y compris les jours futurs. Les congés sans solde en sont déduits.")}</p>}
      {mode === 'week' && <p className="note">{tr("Les heures comptabilisées comprennent les heures réalisées, les congés payés et les heures prévues les jours fériés. La couleur et l'écart les comparent au contrat ; ils ne constituent pas une fiche de paie.")}</p>}

      {columns.length === 0 ? (
        <p className="empty">
          {tr("Ajoute des dentistes et des assistantes dans l'onglet")} <strong>{tr('Équipe')}</strong>{' '}
          {tr('pour construire le planning.')}
        </p>
      ) : (
        <div className="card table-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th className="day-col">{tr('Jour')}</th>
                <th className="dentists-col">{tr('Dentistes')}</th>
                {columns.map((a) => {
                  const bg = assistantColor(state.assistants, a.id)
                  const claudia = plain(a.name).trim().split(/\s+/)[0] === 'claudia'
                  return (
                    <th key={a.id} className="assistant-head" style={{
                      background: bg,
                      color: claudia ? '#ffffff' : readableOn(bg),
                      textShadow: claudia && readableOn(bg) !== '#ffffff' ? '0 1px 3px #000' : undefined,
                    }}>
                      <span aria-label={a.name} style={{ textTransform: 'uppercase' }}>{a.name.trim().split(/\s+/)[0]}</span>
                      {a.role === 'secretary' && <div className="sub role">{tr('Secrétaire')}</div>}
                    </th>
                  )
                })}
                {mode === 'week' && (
                  <th className="add-col">
                    <button
                      type="button"
                      className="btn add-person"
                      aria-label={tr('Ajouter une personne à cette semaine')}
                      title={tr('Ajouter une personne à cette semaine')}
                      onClick={() => setAddingPerson(true)}
                    >
                      <IconPlus />
                    </button>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {visible.map((slot) => {
                const list = getShifts(state, slot.target)
                const date = slot.target.kind === 'date' ? slot.target.date : null
                const holiday = date ? holidayOn(state, date) : undefined
                const custom = date ? (date in state.days && !frozen.has(date)) || !!state.restDays?.[date]?.length : false
                const dentistsOfDay = state.dentists.filter((d) => list.some((s) => s.dentistId === d.id))
                const working = columns.filter((a) => {
                  if (a.role === 'secretary' || !list.some((s) => s.assistantId === a.id && !s.school)) return false
                  if (!date) return true
                  const status = dayStatus(state, a.id, date)
                  if (status === 'holiday' || status === 'vacation' || status === 'child') return false
                  const incidents = incidentsOn(state, a.id, date)
                  if (incidents.some((i) => i.type === 'sick')) return false
                  if (status === 'unpaid' || incidents.some((i) => i.type === 'absence')) {
                    const totals = calcDay(state, a.id, date)
                    return totals.planned > totals.vacation + totals.child + totals.unpaid + totals.absence
                  }
                  return true
                }).length
                const lackDentists = dentistsOfDay.length < working
                return (
                  <tr
                    key={slot.key}
                    className={`${holiday ? 'is-holiday' : ''}${date === today() ? ' is-today' : ''}`}
                  >
                    <th scope="row" className="day-cell">
                      <div className="day-name">{WEEKDAYS[slot.weekday]}</div>
                      {slot.dateLabel && <div className="sub">{slot.dateLabel}</div>}
                      {holiday && <span className="badge holiday">{tr('Férié')} · {holiday.name}</span>}
                      {custom && date && (
                        <div>
                          <span className="badge custom">                          {tr('Modifié')}</span>{' '}
                          <button type="button" className="link" onClick={() => {
                            if (confirm(tr('Rétablir les horaires fixes et les repos de toutes les personnes pour ce jour ? Les incidents restent enregistrés.')))
                              update((s) => resetDay(s, date))
                          }}>
                                                      {tr('Rétablir')}
                          </button>
                        </div>
                      )}
                    </th>
                    <td
                      className="dentists-cell"
                      title={
                        lackDentists
                          ? tr('Dentistes manquants : {d} {dl} pour {w} {wl}', {
                              d: dentistsOfDay.length,
                              dl: dentistsOfDay.length === 1 ? tr('dentiste') : tr('dentistes'),
                              w: working,
                              wl: working === 1 ? tr('assistante') : tr('assistantes'),
                            })
                          : dentistsOfDay.map((d) => d.name).join(', ')
                      }
                    >
                      {dentistsOfDay.length === 0 && working === 0 ? (
                        <span className="muted">–</span>
                      ) : (
                        <>
                          <strong className={lackDentists ? 'neg' : ''}>{dentistsOfDay.length}</strong>{' '}
                          <span className="sub">                          {dentistsOfDay.length === 1 ? tr('dentiste') : tr('dentistes')}</span>
                          <div className="sub">
                                                      {working} {working === 1 ? tr('assistante') : tr('assistantes')}
                          </div>
                        </>
                      )}
                    </td>
                    {columns.map((a) => {
                      const color = assistantColor(state.assistants, a.id)
                      const rest = date ? isRestOverride(state, a.id, date) : false
                      const cell = list
                        .filter((s) => s.assistantId === a.id)
                        .sort((x, y) => toMin(x.start) - toMin(y.start))
                      const status: DayStatus | null = date
                        ? dayStatus(state, a.id, date)
                        : cell.some((s) => s.school)
                          ? 'school'
                        : cell.length > 0
                          ? null
                          : a.schoolDays?.includes(slot.weekday)
                            ? 'school'
                            : slot.weekday < 5
                              ? 'rest'
                              : null
                      const incs = (date ? incidentsOn(state, a.id, date) : []).filter(
                        (i) => !(status && (i.type === 'vacation' || i.type === 'child' || i.type === 'unpaid')),
                      )
                      const unpaidTotals = date && status === 'unpaid' ? calcDay(state, a.id, date) : null
                      const absenceTotals = date && incs.some((i) => i.type === 'absence') ? calcDay(state, a.id, date) : null
                      const timedAbsence = incs.some((i) => i.type === 'absence' && timeRange(i.absenceStartTime, i.absenceEndTime))
                      const manualAbsence = timedAbsence && timedAbsenceNeedsManual(cell, status === 'school')
                      return (
                        <td
                          key={a.id}
                          className={`slot${status ? ` st-${status}` : ''}`}
                          style={!status && cell.length ? { background: tint(color) } : undefined}
                        >
                          {status && (
                            <div className="status-label">
                              {STATUS_LABEL[status]}
                              {unpaidTotals && (
                                <>
                                  <div className="status-hours">{tr('Sans solde : {hours}', { hours: fmtMin(unpaidTotals.unpaid) })}</div>
                                  <div className="status-hours">{tr('Réalisées : {hours}', { hours: fmtMin(unpaidTotals.worked) })}</div>
                                </>
                              )}
                              {status === 'school' && <div className="status-hours">{cell.find((s) => s.school) ? cell.filter((s) => s.school).map((s) => `${s.start}–${s.end}`).join(', ') : SCHOOL_HOURS_TEXT}</div>}
                            </div>
                          )}
                          {status === 'school' && cell.filter((s) => s.school).map((s) => (
                            <button key={s.id} type="button" className="link" onClick={() => setEditing({ slotKey: slot.key, shift: s })}>
                              {tr('Modifier le créneau')}
                            </button>
                          ))}
                          {!status && cell.map((s) => {
                            const dentist = s.dentistId ? dentistById.get(s.dentistId) : undefined
                            const remainingTimes = shiftTimesWithoutAbsences(s, incs)
                            return (
                              <div key={s.id} className="shift" style={{ borderLeftColor: color }}>
                                <button
                                  type="button"
                                  className="shift-main"
                                  title={tr('Modifier le créneau')}
                                  onClick={() => setEditing({ slotKey: slot.key, shift: s })}
                                >
                                  <strong>
                                    {remainingTimes.length ? remainingTimes.join(' / ') : tr('Aucune présence')}
                                  </strong>
                                  {absenceTotals && !timedAbsence && <span className="sub">{tr('Horaire prévu')}</span>}
                                  <span className="with">
                                    {dentist ? (
                                      <>
                                        <span className="dot" style={{ background: dentist.color }} /> {dentist.name}
                                      </>
                                    ) : s.label ? (
                                      s.label
                                    ) : a.role === 'secretary' ? (
                                      tr('Secrétariat')
                                    ) : (
                                      tr('Sans dentiste')
                                    )}
                                  </span>
                                  {!timedAbsence && <span className="sub">
                                    {fmtMin(shiftMinutes(s))}
                                    {s.breakMin > 0 && ` · ${tr('pause {n} min', { n: s.breakMin })}`}
                                  </span>}
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn danger"
                                  aria-label={tr('Supprimer le créneau')}
                                  onClick={() => update((st) => removeShift(st, slot.target, s.id))}
                                >
                                  <IconClose />
                                </button>
                              </div>
                            )
                          })}
                          {incs.map((i) => (
                            <span key={i.id} className={`badge inc-${i.type}`}>
                              {INCIDENT_META[i.type].short}
                              {timeRange(i.absenceStartTime, i.absenceEndTime) && ` · ${timeRange(i.absenceStartTime, i.absenceEndTime)}`}
                            </span>
                          ))}
                          {absenceTotals && (
                            <div className="sub">
                              <div>{tr('Absence déduite : {hours}', { hours: fmtMin(absenceTotals.absence) })}</div>
                              {!unpaidTotals && <div>{tr('Réalisées : {hours}', { hours: fmtMin(absenceTotals.worked) })}</div>}
                              {manualAbsence && <div>{tr('Pause ou école : vérifiez la durée déduite manuellement.')}</div>}
                            </div>
                          )}
                          {!rest && <button
                            type="button"
                            className="add-cell"
                            aria-label={tr('Ajouter un créneau à {name}', { name: a.name })}
                            onClick={() => setEditing({ slotKey: slot.key, assistantId: a.id, shift: null })}
                          >
                            <IconPlus />
                          </button>}
                          {date && (
                            <>
                              <button type="button" className="cell-incident" aria-label={tr('Gérer {name} le {date}', { name: a.name, date: formatDay(date) })} onClick={() => setManaging({ assistantId: a.id, date })}>
                                {tr('Gérer')}
                              </button>
                              <button
                                type="button"
                                className="cell-incident cell-rest"
                                aria-label={tr(rest ? 'Retirer le repos de {name} le {date}' : 'Ajouter un repos pour {name} le {date}', { name: a.name, date: formatDay(date) })}
                                onClick={() => changeRestDay(a.id, date, !rest)}
                              >
                                {tr(rest ? 'Retirer repos' : '+ Repos')}
                              </button>
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              {mode === 'template' && (
                <tr>
                  <th colSpan={2}>{tr('Heures par semaine (horaires fixes)')}</th>
                  {columns.map((a) => (
                    <td key={a.id} className="total-cell">
                      <strong>{fmtMin(plannedOf(a))}</strong>
                      <div className="sub">{tr('contrat {h}h', { h: a.weeklyHours })}</div>
                    </td>
                  ))}
                </tr>
              )}
              {mode === 'week' && (
                <>
                  <tr>
                    <th colSpan={2}>{tr('Heures du contrat (semaine)')}</th>
                    {columns.map((a) => (
                      <td key={a.id} className="total-cell">{fmtMin(a.weeklyHours * 60)}</td>
                    ))}
                  </tr>
                  <tr>
                    <th colSpan={2}>{tr('Heures réalisées')}</th>
                    {weeklyTotals.map(({ a, total }) => (
                      <td key={a.id} className="total-cell"><strong>{fmtMin(total.worked)}</strong></td>
                    ))}
                  </tr>
                  <tr>
                    <th colSpan={2}>{tr('Heures comptabilisées')}</th>
                    {weeklyTotals.map(({ a, total }) => {
                      const difference = total.paid - a.weeklyHours * 60
                      return (
                        <td key={a.id} className={`total-cell${difference < 0 ? ' total-less' : difference > 0 ? ' total-more' : ''}`}>
                          <strong>{fmtMin(total.paid)}</strong>
                          {difference !== 0 && <div>{difference > 0 ? '+' : ''}{fmtMin(difference)}</div>}
                        </td>
                      )
                    })}
                  </tr>
                </>
              )}
            </tfoot>
          </table>
        </div>
      )}

      {addingPerson && (
        <AddPerson
          monday={monday}
          candidates={state.assistants.filter((a) => !columns.some((c) => c.id === a.id))}
          usedColors={state.assistants.map((a) => assistantColor(state.assistants, a.id))}
          onClose={() => setAddingPerson(false)}
          onAddExisting={(id) => {
            update((s) => ({
              ...s,
              weekPeople: { ...s.weekPeople, [monday]: [...(s.weekPeople?.[monday] ?? []), id] },
            }))
            setAddingPerson(false)
          }}
          onCreate={(person) => {
            update((s) => ({
              ...s,
              assistants: [...s.assistants, person],
              weekPeople: { ...s.weekPeople, [monday]: [...(s.weekPeople?.[monday] ?? []), person.id] },
            }))
            setAddingPerson(false)
          }}
        />
      )}

      {incidentFor && (
        <IncidentForm
          state={state}
          incident={incidentFor.incident}
          defaults={incidentFor}
          onClose={() => setIncidentFor(null)}
          onSave={(incident) => {
            update((s) => ({
              ...s,
              incidents: s.incidents.some((item) => item.id === incident.id)
                ? s.incidents.map((item) => item.id === incident.id ? incident : item)
                : [...s.incidents, incident],
            }))
            setIncidentFor(null)
          }}
        />
      )}

      {managing && (() => {
        const { assistantId, date } = managing
        const person = state.assistants.find((a) => a.id === assistantId)
        const rest = isRestOverride(state, assistantId, date)
        const shifts = scheduledShifts(state, date).filter((shift) => shift.assistantId === assistantId)
        const incidents = incidentsOn(state, assistantId, date)
        return (
          <Modal title={tr('Gérer {name} le {date}', { name: person?.name.trim().split(/\s+/)[0] ?? '', date: formatDay(date) })} onClose={() => setManaging(null)}>
            <div className="day-manager">
              {holidayOn(state, date) && <p className="note">{tr('Jour férié : les horaires restent enregistrés mais ne sont pas comptés comme heures travaillées.')}</p>}
              <label className="check">
                <input type="checkbox" checked={rest} onChange={(e) => {
                  changeRestDay(assistantId, date, e.target.checked)
                }} />
                {tr('Repos pour cette date')}
              </label>
              <p className="note">{tr('Le repos suspend les horaires de ce jour sans les supprimer et ne supprime pas les incidents.')}</p>
              <h3>{tr('Créneaux')}</h3>
              {shifts.length === 0 && (
                <p className="note">
                  {person?.schoolDays?.includes(weekdayIndex(date))
                    ? tr("École dans les horaires fixes : ajoutez un créneau pour changer cette journée ou cochez repos.")
                    : tr('Aucun créneau enregistré.')}
                </p>
              )}
              {rest && <p className="note">{tr("Décochez le repos pour modifier les créneaux ou en ajouter.")}</p>}
              {shifts.map((shift) => (
                <div className="manager-entry" key={shift.id}>
                  <span>{shift.start}–{shift.end} · {shift.school ? tr('École') : (dentistById.get(shift.dentistId ?? '')?.name ?? shift.label ?? tr('Sans dentiste'))} · {tr('pause {n} min', { n: shift.breakMin })}</span>
                  <div className="manager-actions">
                    <button type="button" className="btn small" disabled={rest} onClick={() => {
                      setManaging(null)
                      setEditing({ slotKey: date, shift })
                    }}>{tr('Modifier')}</button>
                    <button type="button" className="btn small" disabled={rest} onClick={() => {
                      if (confirm(tr('Supprimer ce créneau pour cette date ?')))
                        update((s) => removeShift(s, { kind: 'date', date }, shift.id))
                    }}>{tr('Supprimer')}</button>
                  </div>
                </div>
              ))}
              <button type="button" className="btn" disabled={rest} onClick={() => {
                setManaging(null)
                setEditing({ slotKey: date, assistantId, shift: null })
              }}>{tr('Ajouter un créneau')}</button>
              <h3>{tr('Incidents')}</h3>
              {incidents.length === 0 && <p className="note">{tr('Aucun incident enregistré.')}</p>}
              {incidents.map((incident) => (
                <div className="manager-entry" key={incident.id}>
                  <span>
                    <strong>{INCIDENT_META[incident.type].short}</strong>{' · '}
                    {incident.startDate}{incident.endDate !== incident.startDate && ` → ${incident.endDate}`}
                    {timeRange(incident.absenceStartTime, incident.absenceEndTime) && ` · ${timeRange(incident.absenceStartTime, incident.absenceEndTime)}`}
                    {incident.minutes !== null && !timeRange(incident.absenceStartTime, incident.absenceEndTime) && ` · ${fmtMin(incident.minutes)}`}
                    {incident.note && ` · ${incident.note}`}
                  </span>
                  <div className="manager-actions">
                    <button type="button" className="btn small" onClick={() => {
                      setManaging(null)
                      setIncidentFor({ assistantId, date, incident })
                    }}>{tr('Modifier')}</button>
                    <button type="button" className="btn small" onClick={() => {
                      if (confirm(tr('Supprimer tout cet incident, du {start} au {end} ?', { start: incident.startDate, end: incident.endDate })))
                        guard(() => update((s) => ({ ...s, incidents: s.incidents.filter((item) => item.id !== incident.id) })))
                    }}>{tr('Supprimer')}</button>
                  </div>
                </div>
              ))}
              {incidents.some((incident) => incident.startDate !== incident.endDate) && (
                <p className="warn">{tr("Modifier ou supprimer un incident concerne toute sa période, pas seulement ce jour.")}</p>
              )}
              <button type="button" className="btn" onClick={() => {
                setManaging(null)
                setIncidentFor({ assistantId, date, incident: null })
              }}>{tr('Ajouter un incident')}</button>
            </div>
          </Modal>
        )
      })()}

      {editing && (
        <ShiftForm
          state={state}
          slots={visible}
          initialSlotKey={editing.slotKey}
          initialAssistantId={editing.assistantId}
          shift={editing.shift}
          onClose={() => setEditing(null)}
          onSave={(shift, targets) => {
            update((s) => targets.reduce((acc, t) => upsertShift(acc, t, shift), s))
            setEditing(null)
          }}
        />
      )}
      {gate}
    </section>
  )
}

function ShiftForm({
  state,
  slots,
  initialSlotKey,
  initialAssistantId,
  shift,
  onClose,
  onSave,
}: {
  state: AppState
  slots: Slot[]
  initialSlotKey: string
  initialAssistantId?: string
  shift: Shift | null
  onClose: () => void
  onSave: (shift: Shift, targets: Target[]) => void
}) {
  const [assistantId, setAssistantId] = useState(
    shift?.assistantId ?? initialAssistantId ?? state.assistants[0]?.id ?? '',
  )
  const [dentistId, setDentistId] = useState(shift?.dentistId ?? '')
  const [school, setSchool] = useState(shift?.school ?? false)
  const [label, setLabel] = useState(shift?.label ?? '')
  const [start, setStart] = useState(shift?.start ?? '09:00')
  const [end, setEnd] = useState(shift?.end ?? '17:00')
  const [breakMin, setBreakMin] = useState(String(shift?.breakMin ?? 60))
  const [selected, setSelected] = useState<string[]>([initialSlotKey])
  const [error, setError] = useState('')
  const { guard, gate } = useCodeGate()

  const toggle = (key: string) =>
    setSelected((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]))

  const submit = () => {
    const brk = Number(breakMin) || 0
    if (!assistantId) return setError(tr('Choisis une assistante.'))
    if (!start || !end || toMin(end) <= toMin(start))
      return setError(tr("L'heure de départ doit être postérieure à l'heure d'arrivée."))
    if (brk < 0 || brk >= toMin(end) - toMin(start))
      return setError(tr("La pause n'est pas valide pour ce créneau horaire."))
    const chosen = shift
      ? slots.filter((s) => s.key === initialSlotKey)
      : slots.filter((s) => selected.includes(s.key))
    if (chosen.length === 0) return setError(tr('Coche au moins un jour.'))

    for (const slot of chosen) {
      if (slot.target.kind === 'date' && isRestOverride(state, assistantId, slot.target.date))
        return setError(tr("Décochez d'abord le repos pour chaque date sélectionnée."))
      const otherShifts = getShifts(state, slot.target).filter((x) => x.id !== shift?.id && x.assistantId === assistantId)
      if ((school && otherShifts.length > 0) || otherShifts.some((x) => x.school))
        return setError(tr("L'école ne peut pas être combinée avec un autre créneau le même jour."))
      const clash = getShifts(state, slot.target).find(
        (x) =>
          x.id !== shift?.id &&
          x.assistantId === assistantId &&
          toMin(x.start) < toMin(end) &&
          toMin(start) < toMin(x.end),
      )
      if (clash)
        return setError(
          tr('Cette assistante a déjà un créneau qui se chevauche ({start}–{end}) le {day}.', {
            start: clash.start,
            end: clash.end,
            day: slot.label,
          }),
        )
    }

    guard(() =>
      onSave(
        {
          id: shift?.id ?? uid(),
          assistantId,
          dentistId: school ? null : dentistId || null,
          start,
          end,
          breakMin: brk,
          label: school || dentistId ? undefined : label.trim() || undefined,
          school: school || undefined,
        },
        chosen.map((s) => s.target),
      ),
    )
  }

  return (
    <Modal title={shift ? tr('Modifier le créneau') : tr('Ajouter un créneau')} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label>
          {tr('Assistante')}
          <select value={assistantId} onChange={(e) => setAssistantId(e.target.value)}>
            {state.assistants.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={school} onChange={(e) => {
            setSchool(e.target.checked)
            if (e.target.checked) {
              setStart('09:00')
              setEnd('17:00')
              setBreakMin('60')
            }
          }} />
          {tr('École ce jour')}
        </label>
        {school && <small>{tr("Une journée d'école compte 7 heures avant les éventuelles absences, quelle que soit la plage horaire.")}</small>}
        {!school && <label>
          {tr('Travaille avec')}
          <select value={dentistId} onChange={(e) => setDentistId(e.target.value)}>
            <option value="">{tr('Sans dentiste')}</option>
            {state.dentists.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>}
        {!school && !dentistId && (
          <label>
            {tr('Tâche (facultatif)')}
            <input value={label} placeholder={tr('Stérilisation')} onChange={(e) => setLabel(e.target.value)} />
          </label>
        )}
        <div className="row">
          <label>
            {tr('Arrivée')}
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            {tr('Départ')}
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label>
            {tr('Pause (min)')}
            <input type="number" min={0} step={5} value={breakMin} onChange={(e) => setBreakMin(e.target.value)} />
          </label>
        </div>
        {toMin(end) - toMin(start) - (Number(breakMin) || 0) > 360 && (Number(breakMin) || 0) < 20 && (
          <p className="warn">
            {tr(
              "Attention : dès 6 h de travail consécutives, la loi exige une pause d'au moins 20 minutes (la convention collective peut prévoir plus).",
            )}
          </p>
        )}
        {!shift && (
          <fieldset>
            <legend>{tr('Appliquer à ces jours')}</legend>
            <div className="chips">
              {slots.map((s) => (
                <label key={s.key} className={`chip${selected.includes(s.key) ? ' on' : ''}`}>
                  <input type="checkbox" checked={selected.includes(s.key)} onChange={() => toggle(s.key)} />
                  {WEEKDAYS[s.weekday].slice(0, 3)}
                  {s.target.kind === 'date' && ` ${s.target.date.slice(8)}`}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {tr('Annuler')}
          </button>
          <button type="submit" className="btn primary">
            {tr('Enregistrer')}
          </button>
        </div>
      </form>
      {gate}
    </Modal>
  )
}

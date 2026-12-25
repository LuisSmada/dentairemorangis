import { useState } from 'react'
import type { AppState, Incident, IncidentType } from '../types'
import { CHILD_SICK_DAYS_PER_YEAR, INCIDENT_META, INCIDENT_ORDER } from '../lib/meta'
import { yearAbsence } from '../lib/calc'
import { fmtMin, parseDuration, toMin } from '../lib/time'
import { uid } from '../lib/ops'
import { Modal } from './ui'
import { useCodeGate } from './CodeGate'
import { tr } from '../i18n'

export function IncidentForm({
  state,
  incident,
  defaults,
  onClose,
  onSave,
}: {
  state: AppState
  incident: Incident | null
  defaults?: { assistantId?: string; date?: string; type?: IncidentType }
  onClose: () => void
  onSave: (incident: Incident) => void
}) {
  const [assistantId, setAssistantId] = useState(
    incident?.assistantId ?? defaults?.assistantId ?? state.assistants[0]?.id ?? '',
  )
  const [type, setType] = useState<IncidentType>(incident?.type ?? defaults?.type ?? 'vacation')
  const [startDate, setStartDate] = useState(incident?.startDate ?? defaults?.date ?? '')
  const [endDate, setEndDate] = useState(incident?.endDate ?? defaults?.date ?? '')
  const [hoursText, setHoursText] = useState(
    incident?.minutes != null ? fmtMin(incident.minutes) : '',
  )
  const [absenceMode, setAbsenceMode] = useState<'full' | 'partial'>(
    (incident?.type === 'unpaid' || incident?.type === 'absence') && incident.minutes != null ? 'partial' : 'full',
  )
  const [absenceStartTime, setAbsenceStartTime] = useState(incident?.absenceStartTime ?? '')
  const [absenceEndTime, setAbsenceEndTime] = useState(incident?.absenceEndTime ?? '')
  const [durationEdited, setDurationEdited] = useState(incident?.minutes != null)
  const [note, setNote] = useState(incident?.note ?? '')
  const [error, setError] = useState('')
  const { guard, gate } = useCodeGate()

  const isHours = INCIDENT_META[type].kind === 'hours'
  const hasAbsenceMode = type === 'unpaid' || type === 'absence'

  const updateAbsenceTimes = (start: string, end: string) => {
    setAbsenceStartTime(start)
    setAbsenceEndTime(end)
    if (!durationEdited) {
      setHoursText(start && end && toMin(end) > toMin(start) ? fmtMin(toMin(end) - toMin(start)) : '')
    }
  }

  const submit = () => {
    if (!assistantId) return setError(tr('Choisissez une personne.'))
    if (!startDate) return setError(tr('Indiquez la date.'))
    const end = isHours ? startDate : endDate
    if (!end) return setError(tr('Indiquez la date de fin.'))
    if (end < startDate) return setError(tr('La date de fin ne peut pas être antérieure à la date de début.'))
    if (type === 'absence' && absenceMode === 'partial' && (absenceStartTime || absenceEndTime) &&
      (!absenceStartTime || !absenceEndTime || toMin(absenceEndTime) <= toMin(absenceStartTime)))
      return setError(tr("Indiquez les deux horaires ; la fin doit être après le début, le même jour."))
    let minutes: number | null = null
    if (!(hasAbsenceMode && absenceMode === 'full') && hoursText.trim()) {
      minutes = parseDuration(hoursText)
      if (minutes === null || minutes < 0 ||
        (minutes === 0 && !(type === 'absence' && absenceMode === 'partial' && absenceStartTime && absenceEndTime)))
        return setError(tr('Durée non valide. Exemples : 1h30, 1,5 ou 45min.'))
    } else if (isHours || (hasAbsenceMode && absenceMode === 'partial')) {
      return setError(tr('Indiquez la durée (par exemple 15min ou 1h30).'))
    }
    if (type === 'absence' && absenceMode === 'partial' && (absenceStartTime || absenceEndTime)) {
      if (minutes !== null && minutes > toMin(absenceEndTime) - toMin(absenceStartTime))
        return setError(tr("La durée déduite ne peut pas dépasser l'intervalle de l'absence."))
    }
    guard(() =>
      onSave({
        id: incident?.id ?? uid(),
        assistantId,
        type,
        startDate,
        endDate: end,
        minutes,
        ...(type === 'absence' && absenceMode === 'partial' && absenceStartTime && absenceEndTime
          ? { absenceStartTime, absenceEndTime }
          : {}),
        note: note.trim(),
      }),
    )
  }

  return (
    <Modal title={incident ? tr("Modifier l'incident") : tr('Ajouter un incident')} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label>
          {tr('Personne')}
          <select value={assistantId} onChange={(e) => setAssistantId(e.target.value)}>
            {state.assistants.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr('Type')}
          <select value={type} onChange={(e) => {
            const nextType = e.target.value as IncidentType
            if ((nextType === 'unpaid' || nextType === 'absence') && !hasAbsenceMode)
              setAbsenceMode(hoursText.trim() ? 'partial' : 'full')
            setType(nextType)
          }}>
            {INCIDENT_ORDER.map((t) => (
              <option key={t} value={t}>
                {INCIDENT_META[t].label}
              </option>
            ))}
          </select>
          <small>{INCIDENT_META[type].hint}</small>
          {type === 'child' && assistantId && (() => {
            const year = Number((startDate || new Date().toISOString().slice(0, 10)).slice(0, 4))
            const used = yearAbsence(state, assistantId, 'child', year).days
            return (
              <small className={used > CHILD_SICK_DAYS_PER_YEAR ? 'neg' : undefined}>
                {tr('Jours déjà enregistrés en {year} : {used} sur {max}', { year, used, max: CHILD_SICK_DAYS_PER_YEAR })}
              </small>
            )
          })()}
        </label>
        {hasAbsenceMode && (
          <fieldset>
            <legend>{type === 'unpaid' ? tr('Durée du congé sans solde') : tr("Durée de l'absence")}</legend>
            <div className="chips">
              <label className={`chip${absenceMode === 'full' ? ' on' : ''}`}>
                <input type="radio" name="absence-duration" checked={absenceMode === 'full'} onChange={() => setAbsenceMode('full')} />
                {tr('Journée complète')}
              </label>
              <label className={`chip${absenceMode === 'partial' ? ' on' : ''}`}>
                <input type="radio" name="absence-duration" checked={absenceMode === 'partial'} onChange={() => setAbsenceMode('partial')} />
                {tr('Quelques heures')}
              </label>
            </div>
          </fieldset>
        )}
        {type === 'absence' && absenceMode === 'partial' && (
          <>
            <div className="row">
              <label>
                {tr("Début de l'absence (facultatif)")}
                <input type="time" value={absenceStartTime} onChange={(e) => updateAbsenceTimes(e.target.value, absenceEndTime)} />
              </label>
              <label>
                {tr("Fin de l'absence (facultatif)")}
                <input type="time" value={absenceEndTime} onChange={(e) => updateAbsenceTimes(absenceStartTime, e.target.value)} />
              </label>
            </div>
            <small>{tr("Avec des horaires, les heures non travaillées sont calculées par jour à partir du planning. Une pause de 60 minutes est placée de 13h à 14h si le créneau couvre cette période. Pour l'école ou toute autre pause, indiquez manuellement la durée à déduire ci-dessous. Les horaires s'appliquent à chaque jour de la période.")}</small>
          </>
        )}
        <div className="row">
          <label>
            {isHours ? tr("Date de l'événement") : tr('Du')}
            <input type="date" required value={startDate} onChange={(e) => {
              const date = e.target.value
              if (!endDate || endDate === startDate) setEndDate(date)
              setStartDate(date)
            }} />
          </label>
          {!isHours && (
            <label>
              {tr('Au')}
              <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </label>
          )}
          {(!hasAbsenceMode || absenceMode === 'partial') && (
            <label>
              {isHours ? tr('Durée') : type === 'absence' && absenceStartTime && absenceEndTime ? tr('Durée par jour si calcul manuel') : hasAbsenceMode ? tr('Heures non travaillées par jour') : tr('Heures par jour (facultatif)')}
              <input
                value={hoursText}
                placeholder={isHours || hasAbsenceMode ? '15min, 1h30, 1,5' : tr('vide = journée complète')}
                onChange={(e) => {
                  setHoursText(e.target.value)
                  setDurationEdited(true)
                }}
              />
            </label>
          )}
        </div>
        {hasAbsenceMode && !(type === 'absence' && absenceMode === 'partial' && absenceStartTime && absenceEndTime) && (
          <small>{tr("Pour quelques heures, indiquez la durée non travaillée par jour : elle est limitée aux heures prévues. Gardez le créneau prévu : la durée non travaillée est déduite automatiquement. Sans horaire prévu, aucune heure n'est déduite.")}</small>
        )}
        {isHours && <small>{tr("La date et la durée sont enregistrées pour chaque événement et apparaissent dans la fiche mensuelle.")}</small>}
        <label>
          {tr('Note')}
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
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

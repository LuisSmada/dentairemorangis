import { useState } from 'react'
import type { AppState, Assistant, Dentist, Update } from '../types'
import { ASSISTANT_COLORS, CHILD_SICK_DAYS_PER_YEAR, CONTRACT_TYPES, DENTIST_COLORS, WEEKDAYS, assistantColor, personRoleLabel } from '../lib/meta'
import { fmtMin } from '../lib/time'
import { formatShort } from '../lib/dates'
import { removeAssistant, removeDentist, uid } from '../lib/ops'
import { yearAbsence } from '../lib/calc'
import { useCodeGate } from './CodeGate'
import { IconEdit, IconTrash, Modal } from './ui'
import { tr } from '../i18n'

export function Team({ state, update }: { state: AppState; update: Update }) {
  const [dentistEdit, setDentistEdit] = useState<Dentist | 'new' | null>(null)
  const [assistantEdit, setAssistantEdit] = useState<Assistant | 'new' | null>(null)
  const year = new Date().getFullYear()

  return (
    <section className="two-col">
      <div className="card">
        <div className="card-head">
          <h2>{tr('Dentistes')}</h2>
          <button type="button" className="btn primary" onClick={() => setDentistEdit('new')}>
            {tr('+ Dentiste')}
          </button>
        </div>
        {state.dentists.length === 0 ? (
          <p className="empty">{tr('Aucun dentiste pour le moment.')}</p>
        ) : (
          <ul className="plain-list">
            {state.dentists.map((d) => (
              <li key={d.id}>
                <span>
                  <span className="dot" style={{ background: d.color }} /> {d.name}
                </span>
                <span className="nowrap">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={tr('Modifier')}
                    onClick={() => setDentistEdit(d)}
                  >
                    <IconEdit />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={tr('Supprimer')}
                    onClick={() => {
                      if (confirm(tr('Supprimer {name} ? Ses créneaux passeront à « sans dentiste ».', { name: d.name })))
                        update((s) => removeDentist(s, d.id))
                    }}
                  >
                    <IconTrash />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card wide">
        <div className="card-head">
          <h2>{tr('Personnel')}</h2>
          <button type="button" className="btn primary" onClick={() => setAssistantEdit('new')}>
            {tr('+ Personnel')}
          </button>
        </div>
        {state.assistants.length === 0 ? (
          <p className="empty">{tr('Aucune assistante pour le moment.')}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr('Nom')}</th>
                  <th>{tr('Contrat')}</th>
                  <th>{tr('Entrée')}</th>
                  <th>{tr('Début du contrat')}</th>
                  <th>{tr('Fin')}</th>
                  <th>{tr('Heures/sem.')}</th>
                  <th>{tr('Pass Navigo')}</th>
                  <th>{tr('Congés payés {year}', { year })}</th>
                  <th>{tr('Enfant malade {year}', { year })}</th>
                  <th>{tr('Congé sans solde {year}', { year })}</th>
                  <th>{tr('Absences {year}', { year })}</th>
                  <th>{tr('Arrêts maladie {year}', { year })}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {state.assistants.map((a) => {
                  const cp = yearAbsence(state, a.id, 'vacation', year)
                  const child = yearAbsence(state, a.id, 'child', year)
                  const ss = yearAbsence(state, a.id, 'unpaid', year)
                  const absence = yearAbsence(state, a.id, 'absence', year)
                  const sick = yearAbsence(state, a.id, 'sick', year)
                  const fmt = (r: { minutes: number; days: number }) =>
                    r.days === 0
                      ? <strong>{tr('Non').toLocaleUpperCase()}</strong>
                      : <><strong>{tr('Oui').toLocaleUpperCase()}</strong>{tr(' · {days} j ({time})', { days: r.days, time: fmtMin(r.minutes) })}</>
                  return (
                    <tr key={a.id}>
                      <td>
                        <span className="dot" style={{ background: assistantColor(state.assistants, a.id) }} />{' '}
                        <strong>{a.name}</strong>
                        <div className="sub">{personRoleLabel(a)}</div>
                        {a.notes && <div className="sub">{a.notes}</div>}
                      </td>
                      <td>{tr(a.contractType)}</td>
                      <td>{formatShort(a.hireDate)}</td>
                      <td>{formatShort(a.contractStart)}</td>
                      <td>{formatShort(a.contractEnd)}</td>
                      <td className="num">{a.weeklyHours}h</td>
                      <td><strong>{tr(a.navigoPass ? 'Oui' : 'Non').toLocaleUpperCase()}</strong></td>
                      <td>{fmt(cp)}</td>
                      <td>
                        {fmt(child)}
                        <div className={`sub ${child.days > CHILD_SICK_DAYS_PER_YEAR ? 'neg' : ''}`}>
                          {tr('{used} jour(s) sur {max}', { used: child.days, max: CHILD_SICK_DAYS_PER_YEAR })}
                        </div>
                      </td>
                      <td>{fmt(ss)}</td>
                      <td>{fmt(absence)}</td>
                      <td>{fmt(sick)}</td>
                      <td className="nowrap">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={tr('Modifier')}
                          onClick={() => setAssistantEdit(a)}
                        >
                          <IconEdit />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          aria-label={tr('Supprimer')}
                          onClick={() => {
                            if (
                              confirm(
                                tr('Supprimer {name} ? Ses créneaux et incidents seront également supprimés.', {
                                  name: a.name,
                                }),
                              )
                            )
                              update((s) => removeAssistant(s, a.id))
                          }}
                        >
                          <IconTrash />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dentistEdit && (
        <DentistForm
          dentist={dentistEdit === 'new' ? null : dentistEdit}
          index={state.dentists.length}
          onClose={() => setDentistEdit(null)}
          onSave={(d) => {
            update((s) => ({
              ...s,
              dentists: s.dentists.some((x) => x.id === d.id)
                ? s.dentists.map((x) => (x.id === d.id ? d : x))
                : [...s.dentists, d],
            }))
            setDentistEdit(null)
          }}
        />
      )}
      {assistantEdit && (
        <AssistantForm
          assistant={assistantEdit === 'new' ? null : assistantEdit}
          defaultColor={
            assistantEdit === 'new'
              ? (ASSISTANT_COLORS.find((c) => !state.assistants.some((a) => assistantColor(state.assistants, a.id) === c)) ??
                ASSISTANT_COLORS[state.assistants.length % ASSISTANT_COLORS.length])
              : assistantColor(state.assistants, assistantEdit.id)
          }
          onClose={() => setAssistantEdit(null)}
          onSave={(a) => {
            update((s) => ({
              ...s,
              assistants: s.assistants.some((x) => x.id === a.id)
                ? s.assistants.map((x) => (x.id === a.id ? a : x))
                : [...s.assistants, a],
            }))
            setAssistantEdit(null)
          }}
        />
      )}
    </section>
  )
}

function DentistForm({
  dentist,
  index,
  onClose,
  onSave,
}: {
  dentist: Dentist | null
  index: number
  onClose: () => void
  onSave: (d: Dentist) => void
}) {
  const [name, setName] = useState(dentist?.name ?? '')
  const [color, setColor] = useState(dentist?.color ?? DENTIST_COLORS[index % DENTIST_COLORS.length])
  const { guard, gate } = useCodeGate()
  return (
    <Modal title={dentist ? tr('Modifier le dentiste') : tr('Ajouter un dentiste')} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) guard(() => onSave({ id: dentist?.id ?? uid(), name: name.trim(), color }))
        }}
      >
        <label>
          {tr('Nom')}
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('Dr Martin')} />
        </label>
        <label>
          {tr('Couleur')}
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {tr('Annuler')}
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim()}>
            {tr('Enregistrer')}
          </button>
        </div>
      </form>
      {gate}
    </Modal>
  )
}

function AssistantForm({
  assistant,
  defaultColor,
  onClose,
  onSave,
}: {
  assistant: Assistant | null
  defaultColor: string
  onClose: () => void
  onSave: (a: Assistant) => void
}) {
  const [f, setF] = useState<Assistant>(
    assistant
      ? { ...assistant, color: assistant.color || defaultColor }
      : {
          id: uid(),
          name: '',
          color: defaultColor,
          contractType: 'CDI',
          hireDate: '',
          contractStart: '',
          contractEnd: '',
          weeklyHours: 35,
          navigoPass: false,
          notes: '',
        },
  )
  const set = <K extends keyof Assistant>(k: K, v: Assistant[K]) => setF((cur) => ({ ...cur, [k]: v }))
  const [error, setError] = useState('')
  const { guard, gate } = useCodeGate()

  const submit = () => {
    if (!f.name.trim()) return setError(tr('Le nom est obligatoire.'))
    if (!(f.weeklyHours > 0)) return setError(tr('Indiquez les heures hebdomadaires du contrat.'))
    if (f.contractStart && f.contractEnd && f.contractEnd < f.contractStart)
      return setError(tr('La fin du contrat ne peut pas précéder le début.'))
    guard(() => onSave({ ...f, name: f.name.trim() }))
  }

  return (
    <Modal title={assistant ? tr('Modifier le personnel') : tr('Ajouter du personnel')} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="row">
          <label>
            {tr('Nom')}
            <input autoFocus value={f.name} onChange={(e) => set('name', e.target.value)} />
          </label>
          <label className="color-field">
            {tr('Couleur')}
            <input type="color" value={f.color} onChange={(e) => set('color', e.target.value)} />
          </label>
        </div>
        <div className="row">
          <label>
            {tr('Poste')}
            <select
              value={f.role ?? 'assistant'}
              onChange={(e) => set('role', e.target.value as 'assistant' | 'secretary')}
            >
              <option value="assistant">{tr('Assistante dentaire')}</option>
              <option value="secretary">{tr('Secrétaire')}</option>
            </select>
          </label>
          <label>
            {tr('Type de contrat')}
            <select value={f.contractType} onChange={(e) => set('contractType', e.target.value)}>
              {CONTRACT_TYPES.map((c) => (
                <option key={c} value={c}>
                  {tr(c)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr('Heures par semaine')}
            <input
              type="number"
              min={0}
              step={0.5}
              value={f.weeklyHours}
              onChange={(e) => set('weeklyHours', Number(e.target.value))}
            />
          </label>
        </div>
        {f.role !== 'secretary' && (
          <label>
            {tr('Fonction de l’assistante')}
            <select
              value={f.assistantSpecialty ?? 'general'}
              onChange={(e) => set('assistantSpecialty', e.target.value as NonNullable<Assistant['assistantSpecialty']>)}
            >
              <option value="general">{tr('Assistante dentaire')}</option>
              <option value="referente">{tr('Assistante référente')}</option>
              <option value="alternance">{tr('Assistante en alternance')}</option>
            </select>
          </label>
        )}
        <div className="row">
          <label>
            {tr("Date d'entrée")}
            <input type="date" value={f.hireDate} onChange={(e) => set('hireDate', e.target.value)} />
          </label>
          <label>
            {tr('Début du contrat')}
            <input type="date" value={f.contractStart} onChange={(e) => set('contractStart', e.target.value)} />
          </label>
          <label>
            {tr('Fin (si CDD)')}
            <input type="date" value={f.contractEnd} onChange={(e) => set('contractEnd', e.target.value)} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={f.navigoPass} onChange={(e) => set('navigoPass', e.target.checked)} />
          {tr("A un pass Navigo (remboursé par l'employeur)")}
        </label>
        <fieldset>
          <legend>{tr("Jours d'école (alternance)")}</legend>
          <div className="chips">
            {WEEKDAYS.slice(0, 5).map((d, i) => {
              const on = f.schoolDays?.includes(i) ?? false
              return (
                <label key={d} className={`chip${on ? ' on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      set(
                        'schoolDays',
                        on ? (f.schoolDays ?? []).filter((x) => x !== i) : [...(f.schoolDays ?? []), i],
                      )
                    }
                  />
                  {d.slice(0, 3)}
                </label>
              )
            })}
          </div>
        </fieldset>
        <label>
          {tr('Notes')}
          <input value={f.notes} onChange={(e) => set('notes', e.target.value)} />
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

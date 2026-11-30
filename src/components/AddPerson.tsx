import { useState } from 'react'
import type { Assistant } from '../types'
import { ASSISTANT_COLORS, CONTRACT_TYPES } from '../lib/meta'
import { addDays } from '../lib/dates'
import { uid } from '../lib/ops'
import { Modal } from './ui'
import { tr } from '../i18n'

/** Añade una persona a una semana: una ya existente o una nueva (sustitución, interina…). */
export function AddPerson({
  monday,
  candidates,
  usedColors,
  onClose,
  onAddExisting,
  onCreate,
}: {
  monday: string
  candidates: Assistant[]
  usedColors: string[]
  onClose: () => void
  onAddExisting: (id: string) => void
  onCreate: (a: Assistant) => void
}) {
  const [existingId, setExistingId] = useState(candidates[0]?.id ?? '')
  const [name, setName] = useState('')
  const [role, setRole] = useState<'assistant' | 'secretary'>('assistant')
  const [contractType, setContractType] = useState('CDD')
  const [weeklyHours, setWeeklyHours] = useState(35)
  const [onlyThisWeek, setOnlyThisWeek] = useState(true)
  const [error, setError] = useState('')

  const create = () => {
    if (!name.trim()) return setError(tr('Saisis le nom.'))
    if (!(weeklyHours > 0)) return setError(tr('Indique les heures hebdomadaires.'))
    const color = ASSISTANT_COLORS.find((c) => !usedColors.includes(c)) ?? ASSISTANT_COLORS[0]
    onCreate({
      id: uid(),
      name: name.trim(),
      color,
      role,
      contractType,
      hireDate: monday,
      contractStart: monday,
      contractEnd: onlyThisWeek ? addDays(monday, 6) : '',
      weeklyHours,
      navigoPass: false,
      notes: '',
    })
  }

  return (
    <Modal title={tr('Ajouter une personne à cette semaine')} onClose={onClose}>
      <div className="form">
        {candidates.length > 0 && (
          <>
            <div className="row">
              <label>
                {tr('Personne déjà existante')}
                <select value={existingId} onChange={(e) => setExistingId(e.target.value)}>
                  {candidates.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="color-field">
                &nbsp;
                <button type="button" className="btn" disabled={!existingId} onClick={() => onAddExisting(existingId)}>
                  {tr('Ajouter')}
                </button>
              </label>
            </div>
            <p className="note">{tr('Ou crée une nouvelle personne (remplacement, intérimaire…) :')}</p>
          </>
        )}
        <label>
          {tr('Nom')}
          <input autoFocus={candidates.length === 0} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="row">
          <label>
            {tr('Poste')}
            <select value={role} onChange={(e) => setRole(e.target.value as 'assistant' | 'secretary')}>
              <option value="assistant"              >{tr('Assistante dentaire')}</option>
                            <option value="secretary">{tr('Secrétaire')}</option>
            </select>
          </label>
          <label>
            {tr('Contrat')}
            <select value={contractType} onChange={(e) => setContractType(e.target.value)}>
              {CONTRACT_TYPES.map((c) => (
                <option key={c} value={c}>
                  {tr(c)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr('Heures/semaine')}
            <input
              type="number"
              min={0}
              step={0.5}
              value={weeklyHours}
              onChange={(e) => setWeeklyHours(Number(e.target.value))}
            />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={onlyThisWeek} onChange={(e) => setOnlyThisWeek(e.target.checked)} />
          {tr('Uniquement pour cette semaine (le contrat se termine le dimanche)')}
        </label>
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {tr('Annuler')}
          </button>
          <button type="button" className="btn primary" onClick={create}>
            {tr('Créer et ajouter')}
          </button>
        </div>
      </div>
    </Modal>
  )
}

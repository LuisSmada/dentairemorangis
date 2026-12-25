import { useRef, useState, type ReactNode } from 'react'
import { Modal } from './ui'
import { tr } from '../i18n'

// Verrou d'usage contre les modifications involontaires : le code se trouve dans le code de l'application
// et ne remplace pas une vraie protection côté serveur.
const ACCESS_CODE = '2708'

function CodeDialog({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState(false)
  const done = useRef(false)
  const close = () => {
    if (!done.current) onCancel()
  }
  return (
    <Modal title={tr('Code requis')} onClose={close}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (code.trim() === ACCESS_CODE) {
            done.current = true
            onConfirm()
          } else {
            setError(true)
            setCode('')
          }
        }}
      >
        <label>
          {tr('Saisissez le code pour modifier')}
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={code}
            onChange={(e) => {
              setCode(e.target.value)
              setError(false)
            }}
          />
        </label>
        {error && <p className="error">{tr('Code incorrect.')}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>{tr('Annuler')}</button>
          <button type="submit" className="btn primary">{tr('Valider')}</button>
        </div>
      </form>
    </Modal>
  )
}

/** `guard(action)` exécute l'action seulement après saisie du bon code, à chaque fois. Afficher `gate` une fois dans le composant. */
export function useCodeGate(): { guard: (action: () => void) => void; gate: ReactNode } {
  const [pending, setPending] = useState<(() => void) | null>(null)
  return {
    guard: (action) => setPending(() => action),
    gate: pending && (
      <CodeDialog
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const action = pending
          setPending(null)
          action()
        }}
      />
    ),
  }
}

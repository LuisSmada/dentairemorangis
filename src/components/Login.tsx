import { useState } from 'react'
import { signIn } from '../lib/auth'
import { supabaseConfigured } from '../utils/supabase/client'
import { LangSwitch } from './LangSwitch'
import { tr } from '../i18n'

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError('')
    const { error: failure } = await signIn(email, password)
    if (failure) setError(tr('Connexion impossible : vérifiez votre e-mail et votre mot de passe.'))
    setBusy(false)
  }

  return (
    <div className="auth-screen">
      <div className="card auth-card">
        <div className="auth-lang"><LangSwitch /></div>
        <h1>{tr('Suivi des heures')}</h1>
        <p className="note">{tr('Connectez-vous pour accéder aux données du cabinet.')}</p>
        {!supabaseConfigured && (
          <p className="error">
            {tr('Supabase n’est pas configuré : renseignez VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY dans .env, puis redémarrez le serveur.')}
          </p>
        )}
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <label>
            {tr('E-mail')}
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            {tr('Mot de passe')}
            <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="error">{error}</p>}
          <button type="submit" className="btn primary" disabled={busy || !supabaseConfigured}>
            {busy ? tr('Connexion…') : tr('Se connecter')}
          </button>
        </form>
      </div>
    </div>
  )
}

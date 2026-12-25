import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Planning } from './components/Planning'
import { Hours } from './components/Hours'
import { Delays } from './components/Delays'
import { Monthly } from './components/Monthly'
import { Incidents } from './components/Incidents'
import { Team } from './components/Team'
import { Salary } from './components/Salary'
import { Login } from './components/Login'
import { useRemoteState, normalize, type SaveStatus } from './lib/store'
import { signOut, useSession } from './lib/auth'
import { demoState } from './lib/demo'
import { emptyState } from './lib/ops'
import { download, downloadBlob } from './lib/export'
import { today } from './lib/dates'
import { LangSwitch } from './components/LangSwitch'
import { useCodeGate } from './components/CodeGate'
import { tr, useLang } from './i18n'
import type { AppState } from './types'

const TABS = [
  { id: 'planning', label: 'Planning' },
  { id: 'hours', label: 'Heures hebdomadaires' },
  { id: 'delays', label: 'Retards' },
  { id: 'monthly', label: 'Fiche mensuelle' },
  { id: 'salary', label: 'Estimation salaire' },
  { id: 'incidents', label: 'Incidents et jours fériés' },
  { id: 'team', label: 'Équipe' },
] as const
type TabId = (typeof TABS)[number]['id']
const ACCOUNTANT_TABS: TabId[] = ['hours', 'monthly']

function App() {
  const lang = useLang() // re-rend toute l'application quand la langue change
  useEffect(() => {
    document.title = tr('Suivi des heures · Cabinet dentaire')
  }, [lang])
  const session = useSession()

  if (session === undefined)
    return (
      <div className="auth-screen">
        <p className="empty">{tr('Chargement…')}</p>
      </div>
    )
  if (session === null) return <Login />
  return <Authenticated key={session.user.id} email={session.user.email ?? ''} />
}

function Authenticated({ email }: { email: string }) {
  const remote = useRemoteState()

  if (remote.load.phase === 'loading')
    return (
      <div className="auth-screen">
        <p className="empty">{tr('Chargement des données…')}</p>
      </div>
    )
  if (remote.load.phase === 'error' || !remote.state)
    return (
      <div className="auth-screen">
        <div className="card auth-card">
          <h1>{tr('Suivi des heures')}</h1>
          <p className="error">{tr('Impossible de charger les données depuis Supabase. Rien n’a été modifié.')}</p>
          {remote.load.phase === 'error' && <p className="note">{remote.load.message}</p>}
          <div className="actions">
            <button type="button" className="btn primary" onClick={remote.retryLoad}>{tr('Réessayer')}</button>
            <button type="button" className="btn" onClick={() => void signOut()}>{tr('Se déconnecter')}</button>
          </div>
        </div>
      </div>
    )
  if (remote.role === 'none')
    return (
      <div className="auth-screen">
        <div className="card auth-card">
          <h1>{tr('Suivi des heures')}</h1>
          <p className="error">{tr("Ce compte n'est pas autorisé à accéder aux données du cabinet.")}</p>
          <p className="note">{email}</p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => void signOut()}>{tr('Se déconnecter')}</button>
          </div>
        </div>
      </div>
    )
  return (
    <Workspace
      state={remote.state}
      setState={remote.setState}
      save={remote.save}
      saveError={remote.saveError}
      saveNow={remote.retrySave}
      email={email}
      readOnly={remote.role === 'accountant'}
    />
  )
}

function Workspace({
  state,
  setState,
  save,
  saveError,
  saveNow,
  email,
  readOnly,
}: {
  state: AppState
  setState: Dispatch<SetStateAction<AppState>>
  save: SaveStatus
  saveError: string
  saveNow: () => Promise<boolean>
  email: string
  readOnly: boolean
}) {
  const tabs = readOnly ? TABS.filter((t) => ACCOUNTANT_TABS.includes(t.id)) : TABS
  const [tab, setTab] = useState<TabId>(readOnly ? 'monthly' : 'planning')
  const fileRef = useRef<HTMLInputElement>(null)
  const excelRef = useRef<HTMLInputElement>(null)
  const [excelBusy, setExcelBusy] = useState(false)
  const { guard, gate } = useCodeGate()
  const isEmpty = state.assistants.length === 0 && state.dentists.length === 0

  const logout = async () => {
    const saved = await saveNow()
    if (!saved && !confirm(tr('Des modifications n’ont pas pu être enregistrées et seront perdues. Se déconnecter quand même ?'))) return
    await signOut()
  }

  const importFile = async (file: File) => {
    try {
      const data = JSON.parse(await file.text())
      if (typeof data !== 'object' || !data || !('assistants' in data)) throw new Error()
      if (confirm(tr('Cela remplacera toutes les données actuelles. Continuer ?'))) guard(() => setState(normalize(data)))
    } catch {
      alert(tr("Le fichier n'est pas une sauvegarde valide."))
    }
  }

  const exportExcel = async () => {
    setExcelBusy(true)
    try {
      const { makeExcelBackup } = await import('./lib/excelBackup')
      downloadBlob(`sauvegarde-plannings-${today()}.xlsx`, await makeExcelBackup(state))
    } catch (error) {
      console.error('Excel backup export failed', error)
      alert(tr("Impossible de créer la sauvegarde Excel. Vérifiez les données et réessayez."))
    } finally {
      setExcelBusy(false)
    }
  }

  const importExcel = async (file: File) => {
    setExcelBusy(true)
    try {
      let restored: AppState
      try {
        const { readExcelBackup } = await import('./lib/excelBackup')
        restored = await readExcelBackup(file)
      } catch (error) {
        console.error('Excel backup import failed', error)
        alert(tr("Ce fichier Excel n'est pas une sauvegarde valide ou il a été modifié. Les données actuelles n'ont pas changé."))
        return
      }
      if (!confirm(tr("La restauration remplacera toutes les données actuelles par celles de cette sauvegarde. Continuer ?"))) return
      guard(() => {
        setState(restored)
        alert(tr('Sauvegarde Excel restaurée ; son enregistrement dans la base est en cours.'))
      })
    } finally {
      setExcelBusy(false)
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>{tr('Suivi des heures')}</h1>
          <p>{tr('Cabinet dentaire · planning, heures et contrats')}</p>
        </div>
        <div className="header-actions">
          {readOnly ? (
            <span className="save-status save-saved">{tr('Consultation seule')}</span>
          ) : (
            <span className={`save-status save-${save}`} role="status">
              {save === 'saving' ? tr('Enregistrement…') : save === 'error' ? tr('Échec de l’enregistrement') : tr('Enregistré')}
              {save === 'error' && (
                <button type="button" className="link" onClick={() => void saveNow()}>{tr('Réessayer')}</button>
              )}
            </span>
          )}
          {!readOnly && save === 'error' && saveError && <div className="note save-error">{saveError}</div>}
          <LangSwitch />
          <details className="menu">
            <summary className="btn">{tr('Données')} ▾</summary>
          <div className="menu-list">
            <div className="menu-user">{email}</div>
            <button type="button" onClick={() => void logout()}>{tr('Se déconnecter')}</button>
            {!readOnly && (
              <>
            <button
              type="button"
              onClick={() =>
                download(`sauvegarde-heures-${today()}.json`, JSON.stringify(state, null, 2), 'application/json')
              }
            >
              {tr('Exporter une sauvegarde')}
            </button>
            <button type="button" onClick={() => fileRef.current?.click()}>
              {tr('Importer une sauvegarde')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirm(tr("Les données actuelles seront remplacées par des données d'exemple. Continuer ?")))
                  guard(() => setState(demoState()))
              }}
            >
              {tr("Charger des données d'exemple")}
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (confirm(tr('Effacer TOUTES les données ? Cette action est irréversible.'))) guard(() => setState(emptyState()))
              }}
            >
              {tr('Tout effacer')}
            </button>
              </>
            )}
          </div>
          </details>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) importFile(file)
            e.target.value = ''
          }}
        />
        <input
          ref={excelRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void importExcel(file)
            e.target.value = ''
          }}
        />
      </header>

      <nav className="tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'active' : ''}
            onClick={() => setTab(t.id)}
          >
            {tr(t.label)}
          </button>
        ))}
      </nav>

      {isEmpty && !readOnly && (
        <div className="banner">
          <span>
            {tr('Commencez par ajouter des dentistes et des assistantes dans')} <strong>{tr('Équipe')}</strong>,{' '}
            {tr("ou essayez l'application avec des données d'exemple.")}
          </span>
          <button type="button" className="btn" onClick={() => guard(() => setState(demoState()))}>
            {tr("Charger l'exemple")}
          </button>
        </div>
      )}

      <main>
        {tab === 'planning' && <Planning state={state} update={setState} excelBusy={excelBusy} onExportExcel={exportExcel} onImportExcel={() => excelRef.current?.click()} />}
        {tab === 'hours' && <Hours state={state} update={setState} readOnly={readOnly} />}
        {tab === 'delays' && <Delays state={state} update={setState} />}
        {tab === 'monthly' && <Monthly state={state} update={setState} readOnly={readOnly} />}
        {tab === 'salary' && <Salary state={state} />}
        {tab === 'incidents' && <Incidents state={state} update={setState} />}
        {tab === 'team' && <Team state={state} update={setState} />}
      </main>
      {gate}
    </div>
  )
}

export default App

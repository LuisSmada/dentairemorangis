import { LANGS, getLang, setLang, useLang } from '../i18n'

export function LangSwitch() {
  const lang = useLang()
  return (
    <div className="segmented lang-switch" role="group" aria-label="Langue / Idioma / Language">
      {LANGS.map((l) => (
        <button
          key={l.id}
          type="button"
          title={l.label}
          className={(lang || getLang()) === l.id ? 'active' : ''}
          onClick={() => setLang(l.id)}
        >
          {l.short}
        </button>
      ))}
    </div>
  )
}

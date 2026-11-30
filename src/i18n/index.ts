import { useSyncExternalStore } from 'react'
import * as a from './catalog-a'
import * as b from './catalog-b'
import * as c from './catalog-c'

export type Lang = 'fr' | 'es' | 'en'

export const LANGS: { id: Lang; short: string; label: string; locale: string }[] = [
  { id: 'fr', short: 'FR', label: 'Français', locale: 'fr-FR' },
  { id: 'es', short: 'ES', label: 'Español', locale: 'es-ES' },
  { id: 'en', short: 'EN', label: 'English', locale: 'en-GB' },
]

const KEY = 'dentaire-lang'

function initial(): Lang {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'fr' || v === 'es' || v === 'en') return v
  } catch {
    // localStorage indisponible : on garde le français
  }
  return 'fr'
}

let current: Lang = initial()
const listeners = new Set<() => void>()
document.documentElement.lang = current

export const getLang = () => current
export const locale = () => LANGS.find((l) => l.id === current)?.locale ?? 'fr-FR'

export function setLang(lang: Lang) {
  current = lang
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // ignoré
  }
  document.documentElement.lang = lang
  listeners.forEach((fn) => fn())
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

/** Fait re-rendre le composant quand la langue change. */
export const useLang = () => useSyncExternalStore(subscribe, getLang)

/** Traductions : la clé est le texte français ; le français n'a donc pas de catalogue. */
const catalogs: Record<Lang, Record<string, string>> = {
  fr: {},
  es: { ...a.es, ...b.es, ...c.es },
  en: { ...a.en, ...b.en, ...c.en },
}

/**
 * Traduit un texte écrit en français. Les variables s'écrivent {nom} dans le texte.
 * Sans traduction disponible, le texte français est renvoyé tel quel.
 */
export function tr(text: string, vars?: Record<string, string | number>): string {
  const msg = catalogs[current][text] ?? text
  return vars ? msg.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`)) : msg
}

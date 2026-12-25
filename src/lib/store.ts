import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { AppState } from '../types'
import { emptyState, uid } from './ops'
import { plain, schedulePatches } from './schedules'
import { diffRows, hasChanges, toRows, type Rows } from './dbMapping'
import { applyChanges, loadRole, loadState, type Role } from './remote'

const SAVE_DELAY_MS = 400
const RETRY_DELAY_MS = 10_000

/**
 * Cambios de datos puntuales que se aplican una sola vez al cargar.
 * Si la persona todavía no existe, se aplican en cuanto se cree.
 */
const PATCHES: { id: string; apply: (s: AppState) => AppState | null }[] = [
  {
    id: 'anaelle-rosa',
    apply: (s) => {
      const i = s.assistants.findIndex((a) => plain(a.name).includes('anaelle'))
      if (i < 0) return null
      return { ...s, assistants: s.assistants.map((a, k) => (k === i ? { ...a, color: '#ec4899' } : a)) }
    },
  },
  {
    id: 'anaelle-secretaria-2026-10-21',
    apply: (s) => {
      if (s.assistants.some((a) => plain(a.name).includes('anaelle'))) return s
      const id = uid()
      // Lunes a jueves 9:30–19:00 con 1 h de pausa, viernes 9:30–14:30: 39 h semanales
      const template = { ...s.template }
      for (let day = 0; day < 5; day++) {
        template[day] = [
          ...(template[day] ?? []),
          {
            id: uid(),
            assistantId: id,
            dentistId: null,
            start: '09:30',
            end: day === 4 ? '14:30' : '19:00',
            breakMin: day === 4 ? 0 : 60,
          },
        ]
      }
      return {
        ...s,
        template,
        assistants: [
          ...s.assistants,
          {
            id,
            name: 'Anaelle',
            color: '#ec4899',
            role: 'secretary',
            contractType: 'CDI',
            hireDate: '2026-10-21',
            contractStart: '2026-10-21',
            contractEnd: '',
            weeklyHours: 39,
            navigoPass: false,
            notes: '',
          },
        ],
      }
    },
  },
  {
    id: 'corina-cp-2026-11-23-25',
    apply: (s) => {
      const corina = s.assistants.find((a) => plain(a.name).includes('corina'))
      if (!corina) return null
      const dates = ['2026-11-23', '2026-11-25']
      const missing = dates.filter(
        (d) =>
          !s.incidents.some(
            (i) => i.assistantId === corina.id && i.type === 'vacation' && i.startDate <= d && d <= i.endDate,
          ),
      )
      return {
        ...s,
        incidents: [
          ...s.incidents,
          ...missing.map((d) => ({
            id: uid(),
            assistantId: corina.id,
            type: 'vacation' as const,
            startDate: d,
            endDate: d,
            minutes: null,
            note: 'Congés payés',
          })),
        ],
      }
    },
  },
  {
    id: 'corina-fin-contrat-2026-12-31',
    apply: (s) => {
      const matches = s.assistants.filter((a) => plain(a.name).includes('corina'))
      if (matches.length !== 1) return null
      const corina = matches[0]
      const lastDay = '2026-12-31'
      const after = (date: string) => date > lastDay
      const days = Object.fromEntries(
        Object.entries(s.days).map(([date, shifts]) => [
          date,
          after(date) ? shifts.filter((x) => x.assistantId !== corina.id) : shifts,
        ]),
      )
      const restDays = Object.fromEntries(
        Object.entries(s.restDays ?? {}).map(([date, ids]) => [date, after(date) ? ids.filter((id) => id !== corina.id) : ids]),
      )
      const weekPeople = Object.fromEntries(
        Object.entries(s.weekPeople ?? {}).map(([monday, ids]) => [monday, after(monday) ? ids.filter((id) => id !== corina.id) : ids]),
      )
      return {
        ...s,
        days,
        restDays,
        weekPeople,
        assistants: s.assistants.map((a) =>
          a.id === corina.id && (!a.contractEnd || a.contractEnd > lastDay) ? { ...a, contractEnd: lastDay } : a,
        ),
      }
    },
  },
]

const FULL_NAMES = [
  ['corina', 'Corina Popa'],
  ['anaelle', 'Anaelle Prique'],
  ['claudia', 'Claudia Subair'],
  ['daniela', 'Daniela Ciobanu'],
  ['gabriela', 'Gabriela Grosu'],
] as const

const namePatches = FULL_NAMES.map(([first, full]) => ({
  id: `nom-complet-${first}`,
  apply: (s: AppState): AppState | null => {
    const matches = s.assistants.filter((a) => plain(a.name).trim().split(/\s+/)[0] === first)
    if (matches.length !== 1) return null
    const person = matches[0]
    if (plain(person.name).trim() !== first) return s
    return { ...s, assistants: s.assistants.map((a) => a.id === person.id ? { ...a, name: full } : a) }
  },
}))

const specialtyPatches = [
 ['claudia', 'referente'],
 ['corina', 'alternance'],
 ['gabriela', 'alternance'],
 ['daniela', 'alternance'],
] as const

const personSpecialtyPatches = specialtyPatches.map(([first, specialty]) => ({
 id: `poste-${first}-v1`,
 apply: (s: AppState): AppState | null => {
   const matches = s.assistants.filter((a) => plain(a.name).trim().split(/\s+/)[0] === first)
   if (matches.length !== 1) return null
   const person = matches[0]
   if (person.role === 'secretary' || person.assistantSpecialty) return s
   return { ...s, assistants: s.assistants.map((a) => a.id === person.id ? { ...a, assistantSpecialty: specialty } : a) }
 },
}))

const existingAssistantSpecialties = {
 id: 'postes-assistantes-existantes-v1',
 apply: (s: AppState): AppState | null => {
   if (s.assistants.length === 0) return null
   return {
     ...s,
     assistants: s.assistants.map((a) => {
       const first = plain(a.name).trim().split(/\s+/)[0]
       if (a.role === 'secretary' || a.assistantSpecialty || first === 'claudia' || first === 'anaelle') return a
       return { ...a, assistantSpecialty: 'alternance' as const }
     }),
   }
 },
}

function applyPatches(state: AppState): AppState {
  let next = state
  const done = new Set(state.patches ?? [])
  for (const p of [...PATCHES, ...schedulePatches, ...namePatches, ...personSpecialtyPatches, existingAssistantSpecialties]) {
    if (done.has(p.id)) continue
    const result = p.apply(next)
    if (result) {
      next = result
      done.add(p.id)
    }
  }
  return done.size === (state.patches ?? []).length ? state : { ...next, patches: [...done] }
}

export function normalize(raw: unknown): AppState {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Partial<AppState>
  return {
    dentists: Array.isArray(r.dentists) ? r.dentists : base.dentists,
    assistants: Array.isArray(r.assistants) ? r.assistants : base.assistants,
    template: r.template && typeof r.template === 'object' ? r.template : base.template,
    days: r.days && typeof r.days === 'object' ? r.days : base.days,
    restDays: r.restDays && typeof r.restDays === 'object' ? r.restDays : {},
    incidents: Array.isArray(r.incidents) ? r.incidents : base.incidents,
    holidays: Array.isArray(r.holidays) ? r.holidays : base.holidays,
    patches: Array.isArray(r.patches) ? r.patches : [],
    frozen: Array.isArray(r.frozen) ? r.frozen : [],
    weekPeople: r.weekPeople && typeof r.weekPeople === 'object' ? r.weekPeople : {},
    accountantEmail: typeof r.accountantEmail === 'string' ? r.accountantEmail : '',
  }
}

export type SaveStatus = 'saved' | 'saving' | 'error'
export type LoadStatus = { phase: 'loading' } | { phase: 'error'; message: string } | { phase: 'ready' }

/**
 * L'état affiché reflète la base Supabase : il est chargé au démarrage, puis chaque modification
 * est enregistrée en comparant les lignes avec la dernière version connue de la base.
 */
export function useRemoteState() {
  const [state, setStateRaw] = useState<AppState | null>(null)
  const [load, setLoad] = useState<LoadStatus>({ phase: 'loading' })
  const [role, setRole] = useState<Role>('owner')
  const readOnly = role !== 'owner'
  const [save, setSave] = useState<SaveStatus>('saved')
  const [saveError, setSaveError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const synced = useRef<Rows | null>(null)
  const latest = useRef<AppState | null>(null)
  const flushing = useRef<Promise<boolean> | null>(null)
  const again = useRef(false)

  useEffect(() => {
    let cancelled = false
    loadRole()
      .then(async (loadedRole) => [loadedRole, await loadState()] as const)
      .then(([loadedRole, loaded]) => {
        if (cancelled) return
        synced.current = toRows(loaded)
        setRole(loadedRole)
        // Les correctifs ponctuels éventuels sont enregistrés par la synchronisation habituelle (propriétaire uniquement).
        setStateRaw(loadedRole === 'owner' ? applyPatches(loaded) : loaded)
        setLoad({ phase: 'ready' })
      })
      .catch((error: unknown) => {
        console.error('Supabase load failed', error)
        if (!cancelled)
          setLoad({ phase: 'error', message: error instanceof Error ? error.message : String(error) })
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  const flush = useCallback((): Promise<boolean> => {
    if (flushing.current) {
      again.current = true
      return flushing.current
    }
    const run = (async () => {
      try {
        do {
          again.current = false
          const target = latest.current
          const base = synced.current
          if (!target || !base) break
          const next = toRows(target)
          const changes = diffRows(base, next)
          if (hasChanges(changes)) {
            setSave('saving')
            await applyChanges(changes)
          }
          synced.current = next
        } while (again.current)
        setSave('saved')
        setSaveError('')
        return true
      } catch (error) {
        console.error('Supabase save failed', error)
        setSaveError(error instanceof Error ? error.message : String(error))
        setSave('error')
        return false
      }
    })().finally(() => {
      flushing.current = null
    })
    flushing.current = run
    return run
  }, [])

  useEffect(() => {
    if (!state || load.phase !== 'ready' || readOnly) return
    latest.current = state
    const timer = window.setTimeout(() => void flush(), SAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [state, load.phase, readOnly, flush])

  useEffect(() => {
    if (save !== 'error') return
    const timer = window.setTimeout(() => void flush(), RETRY_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [save, flush])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      const target = latest.current
      const base = synced.current
      if (target && base && hasChanges(diffRows(base, toRows(target)))) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const setState = useCallback<Dispatch<SetStateAction<AppState>>>(
    (action) => {
      if (readOnly) return
      setStateRaw((previous) =>
        previous ? (typeof action === 'function' ? action(previous) : action) : previous,
      )
    },
    [readOnly],
  )

  const retryLoad = useCallback(() => {
    setLoad({ phase: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  return { state, setState, load, save, saveError, role, retryLoad, retrySave: flush }
}

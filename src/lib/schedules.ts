import type { AppState, Dentist, Shift } from '../types'
import { DENTIST_COLORS, SCHOOL_MINUTES } from './meta'
import { uid } from './ops'
import { toMin } from './time'

export const plain = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const dentistKey = (name: string) =>
  plain(name)
    .replace(/[^a-z]/g, '')
    .replace(/^dr/, '')

interface DentistDef {
  name: string
  /** Variantes del nombre ya existentes que se reconocen como la misma persona */
  keys: string[]
}

const JOURNO_R: DentistDef = { name: 'Dr. Journo Ruben', keys: ['journor', 'journoruben'] }
const JOURNO_E: DentistDef = { name: 'Dr. Journo Eden', keys: ['journoe', 'journoeden'] }
const GUENICHE: DentistDef = {
  name: 'Dr. Gueniche David',
  keys: ['gueniche', 'guenichedavid', 'geniche', 'genichedavid'],
}
const ITTAH_D: DentistDef = { name: 'Dr. Ittah David', keys: ['ittahd', 'ittahdavid'] }
const ITTAH_ELLIE: DentistDef = { name: 'Dr. Ittah Ellie', keys: ['ittahellie'] }
const DENTIST_DEFS = [JOURNO_R, JOURNO_E, GUENICHE, ITTAH_D, ITTAH_ELLIE]

/** [día (0 = lunes), entrada, salida, dentista, tarea] */
type Slot = [number, string, string, DentistDef | null, string?]

interface Schedule {
  match: string
  /** Sube al corregir un horario ya aplicado, para que se vuelva a aplicar una vez */
  version?: number
  schoolDays?: number[]
  slots: Slot[]
}

const SCHEDULES: Schedule[] = [
  {
    match: 'corina',
    slots: [
      [0, '09:00', '20:00', JOURNO_R],
      [1, '09:00', '19:30', GUENICHE],
      [2, '09:30', '20:00', JOURNO_R],
      [3, '09:00', '20:00', JOURNO_R],
    ],
  },
  {
    match: 'gabriela',
    schoolDays: [3],
    slots: [
      [0, '09:00', '20:00', ITTAH_D],
      [1, '09:00', '20:00', ITTAH_D],
      [2, '09:00', '20:00', ITTAH_D],
    ],
  },
  {
    match: 'daniela',
    schoolDays: [2],
    slots: [
      [1, '09:00', '20:00', JOURNO_E],
      [3, '09:00', '20:00', JOURNO_E],
      [4, '09:00', '18:00', ITTAH_D],
    ],
  },
  {
    match: 'claudia',
    version: 3,
    slots: [
      [0, '09:30', '19:30', ITTAH_ELLIE],
      [1, '09:30', '15:00', null, 'Stérilisation'],
      [2, '09:00', '19:30', ITTAH_ELLIE],
      [3, '09:30', '19:30', GUENICHE],
      [4, '09:00', '16:30', GUENICHE],
    ],
  },
]

function applySchedule(s: AppState, def: Schedule): AppState | null {
  const person = s.assistants.find((a) => plain(a.name).includes(def.match))
  if (!person) return null

  let dentists: Dentist[] = s.dentists
  const dentistId = (def: DentistDef) => {
    const found = dentists.find((x) => def.keys.includes(dentistKey(x.name)))
    if (found) {
      if (found.name !== def.name) dentists = dentists.map((x) => (x.id === found.id ? { ...x, name: def.name } : x))
      return found.id
    }
    const d: Dentist = {
      id: uid(),
      name: def.name,
      color: DENTIST_COLORS[dentists.length % DENTIST_COLORS.length],
    }
    dentists = [...dentists, d]
    return d.id
  }

  // No se indicaron pausas. La ley exige al menos 20 min cuando se superan 6 h seguidas; aquí se usan 30 min
  // como mínimo en los días de más de 6 h y el resto se reparte entre los días largos (8 h o más) para que
  // la semana cuadre con el contrato. Los días de escuela cuentan como 7 h y entran en el total.
  const minutes = (slot: Slot) => toMin(slot[2]) - toMin(slot[1])
  const gross =
    def.slots.reduce((sum, slot) => sum + minutes(slot), 0) + (def.schoolDays?.length ?? 0) * SCHOOL_MINUTES
  const mediumDays = def.slots.filter((slot) => minutes(slot) > 360 && minutes(slot) < 480).length
  const longDays = def.slots.filter((slot) => minutes(slot) >= 480).length
  const longBreak = longDays
    ? Math.min(
        180,
        Math.max(30, Math.round((gross - person.weeklyHours * 60 - 30 * mediumDays) / longDays / 5) * 5),
      )
    : 0
  const breakFor = (slot: Slot) => (minutes(slot) >= 480 ? longBreak : minutes(slot) > 360 ? 30 : 0)

  const shiftsByDay = new Map<number, Shift[]>()
  for (const slot of def.slots) {
    const [day, start, end, dentist, label] = slot
    shiftsByDay.set(day, [
      ...(shiftsByDay.get(day) ?? []),
      {
        id: uid(),
        assistantId: person.id,
        dentistId: dentist ? dentistId(dentist) : null,
        start,
        end,
        breakMin: breakFor(slot),
        label,
      },
    ])
  }

  const template = { ...s.template }
  for (let day = 0; day < 7; day++) {
    template[day] = [
      ...(template[day] ?? []).filter((x) => x.assistantId !== person.id),
      ...(shiftsByDay.get(day) ?? []),
    ]
  }

  return {
    ...s,
    dentists,
    template,
    assistants: s.assistants.map((a) =>
      a.id === person.id ? { ...a, schoolDays: def.schoolDays ?? a.schoolDays } : a,
    ),
  }
}

export const schedulePatches = [
  {
    // Nombres completos de los dentistas
    id: 'dentistas-nombres-completos',
    apply: (s: AppState): AppState => ({
      ...s,
      dentists: s.dentists.map((d) => {
        const def = DENTIST_DEFS.find((x) => x.keys.includes(dentistKey(d.name)))
        return def ? { ...d, name: def.name } : d
      }),
    }),
  },
  ...SCHEDULES.map((def) => ({
    id: `horario-${def.match}-v${def.version ?? 2}`,
    apply: (s: AppState) => applySchedule(s, def),
  })),
]

import type { AbsenceType, Assistant, IncidentType } from '../types'
import { tr } from '../i18n'

export function personRoleLabel(person: Assistant): string {
  if (person.role === 'secretary') return tr('Secrétaire')
  if (person.assistantSpecialty === 'referente') return tr('Assistante référente')
  if (person.assistantSpecialty === 'alternance') return tr('Assistante en alternance')
  return tr('Assistante dentaire')
}

const weekdayNames = () => [
  tr('Lundi'),
  tr('Mardi'),
  tr('Mercredi'),
  tr('Jeudi'),
  tr('Vendredi'),
  tr('Samedi'),
  tr('Dimanche'),
]

/** Tableau paresseux : les noms sont retraduits à chaque accès (la langue change à l'exécution). */
export const WEEKDAYS: string[] = new Proxy<string[]>([], {
  get: (_target, prop) => Reflect.get(weekdayNames(), prop),
  has: (_target, prop) => Reflect.has(weekdayNames(), prop),
})

export const CONTRACT_TYPES = [
  'CDI',
  'CDD',
  "Contrat d'apprentissage",
  'Contrat de professionnalisation',
  'Stage',
  'Intérim',
  'Autre',
]

export const DENTIST_COLORS = [
  '#0e7490',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#65a30d',
  '#2563eb',
  '#b45309',
  '#475569',
]

export const ABSENCE_TYPES: AbsenceType[] = ['vacation', 'child', 'sick', 'unpaid', 'absence']

/** Enfant malade avec justificatif : jours payés par an et par personne. */
export const CHILD_SICK_DAYS_PER_YEAR = 3

export const STATUS_LABEL: Record<'holiday' | 'vacation' | 'child' | 'unpaid' | 'school' | 'rest', string> = {
  get holiday() {
    return tr('Férié')
  },
  get vacation() {
    return tr('Congés payés')
  },
  get child() {
    return tr('Enfant malade')
  },
  get unpaid() {
    return tr('Congé sans solde')
  },
  get school() {
    return tr('École')
  },
  get rest() {
    return tr('Repos')
  },
}

/** Día de escuela: 9:00–17:00, cuenta como 7 h de trabajo (8 h menos 1 h de pausa). */
export const SCHOOL_HOURS_TEXT = '9h–17h'
export const SCHOOL_MINUTES = 7 * 60

export const ASSISTANT_COLORS = [
  '#e11d48',
  '#2563eb',
  '#0891b2',
  '#db2777',
  '#475569',
  '#a16207',
  '#4f46e5',
  '#0369a1',
  '#be123c',
  '#1e293b',
]

export function assistantColor(assistants: Assistant[], id: string): string {
  const i = assistants.findIndex((a) => a.id === id)
  if (i < 0) return '#94a3b8'
  return assistants[i].color || ASSISTANT_COLORS[i % ASSISTANT_COLORS.length]
}

/** Color con transparencia, para fondos de celda. */
export const tint = (hex: string, alpha = '14') => hex + alpha

/** Blanco u oscuro, según cuál se lea mejor sobre el color de fondo. */
export function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#111827' : '#ffffff'
}

interface IncidentMeta {
  label: string
  short: string
  kind: 'hours' | 'absence'
  hint: string
}

export const INCIDENT_META: Record<IncidentType, IncidentMeta> = {
  vacation: {
    get label() {
      return tr('Congés payés{long}', { long: '' })
    },
    get short() {
      return tr('Congés payés')
    },
    kind: 'absence',
    get hint() {
      return tr('Déduits des heures travaillées mais rémunérés.')
    },
  },
  child: {
    get label() {
      return tr('Enfant malade avec justificatif')
    },
    get short() {
      return tr('Enfant malade')
    },
    kind: 'absence',
    get hint() {
      return tr('Rémunéré, avec justificatif : 3 jours par an au total. Ne compte pas comme une absence.')
    },
  },
  unpaid: {
    get label() {
      return tr('Congé sans solde')
    },
    get short() {
      return tr('Sans solde')
    },
    kind: 'absence',
    get hint() {
      return tr('Déduits et non rémunérés.')
    },
  },
  sick: {
    get label() {
      return tr('Arrêt maladie{long}', { long: '' })
    },
    get short() {
      return tr('Arrêt maladie')
    },
    kind: 'absence',
    get hint() {
      return tr("Déduits et non pris en charge par l'employeur.")
    },
  },
  absence: {
    get label() {
      return tr('Absence')
    },
    get short() {
      return tr('Absence')
    },
    kind: 'absence',
    get hint() {
      return tr('Déduites et non rémunérées.')
    },
  },
  late: {
    get label() {
      return tr('Retard')
    },
    get short() {
      return tr('Retard')
    },
    kind: 'hours',
    get hint() {
      return tr('Arrivée en retard : minutes retirées de la journée.')
    },
  },
  less: {
    get label() {
      return tr('Heures en moins')
    },
    get short() {
      return tr('Heures en moins')
    },
    kind: 'hours',
    get hint() {
      return tr('A fait moins que prévu (départ anticipé, journée plus courte). Retirées de la journée.')
    },
  },
  recovered: {
    get label() {
      return tr('Heures récupérées')
    },
    get short() {
      return tr('Récupérées')
    },
    kind: 'hours',
    get hint() {
      return tr('Heures effectuées pour compenser des retards ou des absences.')
    },
  },
  extra: {
    get label() {
      return tr('Heures en plus')
    },
    get short() {
      return tr('Heures en plus')
    },
    kind: 'hours',
    get hint() {
      return tr('Heures supplémentaires par rapport au planning.')
    },
  },
}

export const INCIDENT_ORDER: IncidentType[] = [
  'vacation',
  'child',
  'unpaid',
  'sick',
  'absence',
  'late',
  'less',
  'recovered',
  'extra',
]

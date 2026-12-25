export interface Dentist {
  id: string
  name: string
  color: string
}

export interface Assistant {
  id: string
  name: string
  color?: string
  /** Puesto; por defecto, asistenta dental */
  role?: 'assistant' | 'secretary'
  assistantSpecialty?: 'general' | 'referente' | 'alternance'
  /** Días de escuela (alternance), 0 = lunes. No cuentan como turno. */
  schoolDays?: number[]
  contractType: string
  hireDate: string
  contractStart: string
  contractEnd: string
  weeklyHours: number
  navigoPass: boolean
  notes: string
}

export interface Shift {
  id: string
  assistantId: string
  dentistId: string | null
  start: string
  end: string
  breakMin: number
  /** Tarea cuando no trabaja con un dentista (p. ej. Stérilisation) */
  label?: string
  school?: boolean
}

export type IncidentType =
  | 'late'
  | 'less'
  | 'extra'
  | 'recovered'
  | 'vacation'
  | 'unpaid'
  | 'sick'
  | 'absence'
  | 'child'

export type AbsenceType = 'vacation' | 'unpaid' | 'sick' | 'absence' | 'child'

export interface Incident {
  id: string
  assistantId: string
  type: IncidentType
  startDate: string
  endDate: string
  /** Minutos. En ausencias, null = jornada completa planificada. */
  minutes: number | null
  absenceStartTime?: string
  absenceEndTime?: string
  note: string
}

export interface Holiday {
  id: string
  date: string
  name: string
}

export interface AppState {
  dentists: Dentist[]
  assistants: Assistant[]
  /** Plantilla semanal: 0 = lunes ... 6 = domingo */
  template: Record<number, Shift[]>
  /** Semanas/días modificados respecto a la plantilla, por fecha ISO */
  days: Record<string, Shift[]>
  /** Descansos específicos que suspenden el horario sin borrarlo. */
  restDays?: Record<string, string[]>
  /** Personas añadidas a una semana concreta (clave: lunes ISO) aunque su contrato no cubra esa semana */
  weekPeople?: Record<string, string[]>
  /** Fechas guardadas automáticamente al cambiar los horarios fijos (no son cambios manuales) */
  frozen?: string[]
  incidents: Incident[]
  holidays: Holiday[]
  /** Correo de la contable, para preparar el envío de la ficha mensual */
  accountantEmail?: string
  /** Correcciones de datos puntuales ya aplicadas */
  patches?: string[]
}

export type Target =
  | { kind: 'date'; date: string }
  | { kind: 'weekday'; weekday: number }

export type Update = (fn: (s: AppState) => AppState) => void

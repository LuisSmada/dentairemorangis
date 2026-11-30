import type { AppState, Assistant, Dentist, Shift } from '../types'
import { ASSISTANT_COLORS, DENTIST_COLORS } from './meta'
import { uid } from './ops'
import { today, mondayOf, addDays } from './dates'

export function demoState(): AppState {
  const dentists: Dentist[] = ['Dr. Martin', 'Dr. Dubois', 'Dr. Leroy'].map((name, i) => ({
    id: uid(),
    name,
    color: DENTIST_COLORS[i],
  }))
  const mk = (
    name: string,
    contractType: string,
    hireDate: string,
    weeklyHours: number,
    navigoPass: boolean,
    color: string,
  ): Assistant => ({
    id: uid(),
    name,
    color,
    contractType,
    hireDate,
    contractStart: hireDate,
    contractEnd: '',
    weeklyHours,
    navigoPass,
    notes: '',
  })
  const assistants = [
    mk('Camille', 'CDI', '2022-09-01', 31, true, ASSISTANT_COLORS[0]),
    mk('Inès', 'CDI', '2023-03-15', 21, false, ASSISTANT_COLORS[1]),
    mk('Léa', 'CDD', '2025-09-01', 16.5, true, ASSISTANT_COLORS[2]),
  ]
  const [a, b, c] = assistants
  const [d1, d2, d3] = dentists
  const shift = (
    assistant: Assistant,
    dentist: Dentist,
    start: string,
    end: string,
    breakMin: number,
  ): Shift => ({
    id: uid(),
    assistantId: assistant.id,
    dentistId: dentist.id,
    start,
    end,
    breakMin,
  })
  const template: AppState['template'] = {
    0: [shift(a, d1, '08:30', '17:30', 60), shift(b, d2, '09:00', '17:00', 60)],
    1: [shift(a, d1, '08:30', '17:30', 60), shift(c, d3, '09:00', '15:00', 30)],
    2: [shift(b, d2, '09:00', '17:00', 60), shift(c, d3, '09:00', '15:00', 30)],
    3: [shift(a, d1, '08:30', '17:30', 60), shift(b, d2, '09:00', '17:00', 60)],
    4: [shift(a, d1, '08:30', '16:30', 60), shift(c, d3, '09:00', '15:00', 30)],
    5: [],
    6: [],
  }
  const monday = mondayOf(today())
  return {
    dentists,
    assistants,
    template,
    days: {},
    incidents: [
      {
        id: uid(),
        assistantId: b.id,
        type: 'late',
        startDate: addDays(monday, 0),
        endDate: addDays(monday, 0),
        minutes: 15,
        note: 'Transport',
      },
    ],
    holidays: [],
  }
}

import type { Assistant } from '../types'
import { plain } from './schedules'

const preferred = ['corina', 'gabriela', 'daniela', 'claudia']

export function orderedAssistants(assistants: Assistant[]): Assistant[] {
  const rank = (name: string) => {
    const index = preferred.indexOf(plain(name).trim().split(/\s+/)[0])
    return index < 0 ? preferred.length : index
  }
  return [...assistants].sort((a, b) => rank(a.name) - rank(b.name))
}

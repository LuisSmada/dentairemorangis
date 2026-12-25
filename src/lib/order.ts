import type { Assistant } from '../types'
import { plain } from './schedules'

const first = ['corina', 'gabriela', 'daniela', 'claudia', 'liudmyla']
const last = ['anaelle']

export function orderedAssistants(assistants: Assistant[]): Assistant[] {
  const rank = (name: string) => {
    const firstName = plain(name).trim().split(/\s+/)[0]
    const head = first.indexOf(firstName)
    if (head >= 0) return head
    const tail = last.indexOf(firstName)
    return tail >= 0 ? first.length + 1 + tail : first.length
  }
  return [...assistants].sort((a, b) => rank(a.name) - rank(b.name))
}

import { locale } from '../i18n'

const pad = (n: number) => String(n).padStart(2, '0')

export function toIso(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function today(): string {
  return toIso(new Date())
}

export function addDays(s: string, n: number): string {
  const d = fromIso(s)
  d.setDate(d.getDate() + n)
  return toIso(d)
}

/** 0 = lunes ... 6 = domingo */
export function weekdayIndex(s: string): number {
  return (fromIso(s).getDay() + 6) % 7
}

export function mondayOf(s: string): string {
  return addDays(s, -weekdayIndex(s))
}

export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

export function eachDay(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end && out.length < 800; d = addDays(d, 1)) out.push(d)
  return out
}

export function isoWeekNumber(s: string): number {
  const d = fromIso(s)
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7))
  const week1 = new Date(d.getFullYear(), 0, 4)
  return (
    1 +
    Math.round(
      ((d.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7,
    )
  )
}

export function formatDay(s: string): string {
  return fromIso(s).toLocaleDateString(locale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

/** Date courte avec année sur deux chiffres : 02/11/26 */
export function formatCompact(s: string): string {
  if (!s) return '—'
  return fromIso(s).toLocaleDateString(locale(), {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  })
}

export function formatShort(s: string): string {
  if (!s) return '—'
  return fromIso(s).toLocaleDateString(locale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

export function formatWeekRange(monday: string): string {
  const end = addDays(monday, 6)
  const f = (s: string, withYear: boolean) =>
    fromIso(s).toLocaleDateString(locale(), {
      day: 'numeric',
      month: 'short',
      ...(withYear ? { year: 'numeric' } : {}),
    })
  return `${f(monday, false)} – ${f(end, true)}`
}

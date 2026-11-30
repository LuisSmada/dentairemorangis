export function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}

export function timeRange(start?: string, end?: string): string {
  return start && end ? `${start}–${end}` : ''
}

/** 450 -> "7h30" */
export function fmtMin(total: number): string {
  const sign = total < 0 ? '-' : ''
  const a = Math.abs(Math.round(total))
  return `${sign}${Math.floor(a / 60)}h${String(a % 60).padStart(2, '0')}`
}

/** Igual que fmtMin pero "–" para cero. */
export function fmtOrDash(total: number): string {
  return Math.round(total) === 0 ? '–' : fmtMin(total)
}

/** Horas decimales con coma, para la contable (7,50). */
export function fmtDecimal(total: number): string {
  return (total / 60).toFixed(2).replace('.', ',')
}

/** Acepta "1h30", "1:30", "1,5", "1.5", "45min". Devuelve minutos o null. */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase().replace(',', '.')
  if (!t) return null
  let m = t.match(/^(\d+)\s*(?:h|:)\s*(\d{1,2})?\s*(?:m|min)?$/)
  if (m) return Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0)
  m = t.match(/^(\d+)\s*(?:m|min)$/)
  if (m) return Number(m[1])
  m = t.match(/^\d+(?:\.\d+)?$/)
  if (m) return Math.round(parseFloat(t) * 60)
  return null
}

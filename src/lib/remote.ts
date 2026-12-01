import type { AppState } from '../types'
import { createClient } from '../utils/supabase/client'
import { fromRows, TABLES, type Changes, type Row } from './dbMapping'

const PAGE = 1000
const UPSERT_CHUNK = 500
const DELETE_CHUNK = 50

type Client = ReturnType<typeof createClient>
let client: Client | undefined
export const db = (): Client => (client ??= createClient())

const chunks = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** PostgREST limite chaque réponse (1000 lignes par défaut) : on pagine. */
async function fetchAll(table: string, key: readonly string[]): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db()
      .from(table)
      .select('*')
      .order(key[0])
      .order(key[1] ?? key[0])
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`${table} : ${error.message}`)
    rows.push(...(data as Row[]))
    if (data.length < PAGE) return rows
  }
}

export type Role = 'owner' | 'accountant' | 'none'

/** Rôle du compte connecté. Si la fonction SQL n'est pas installée, le comportement d'origine (propriétaire) est conservé. */
export async function loadRole(): Promise<Role> {
  const { data, error } = await db().rpc('app_role')
  if (error) {
    console.warn('app_role unavailable', error.message)
    return 'owner'
  }
  return data === 'accountant' || data === 'none' ? data : 'owner'
}

export async function loadState(): Promise<AppState> {
  const entries = await Promise.all(TABLES.map(async (t) => [t.name, await fetchAll(t.name, t.key)] as const))
  return fromRows(Object.fromEntries(entries))
}

export async function applyChanges(changes: Changes): Promise<void> {
  // Les ajouts et modifications passent d'abord (parents avant enfants)...
  for (const table of TABLES) {
    for (const part of chunks(changes[table.name].upserts, UPSERT_CHUNK)) {
      const { error } = await db().from(table.name).upsert(part, { onConflict: table.key.join(',') })
      if (error) throw new Error(`${table.name} : ${error.message}`)
    }
  }
  // ... puis les suppressions (enfants avant parents).
  for (const table of [...TABLES].reverse()) {
    const deletes = changes[table.name].deletes
    if (deletes.length === 0) continue
    if (table.key.length === 1) {
      const [column] = table.key
      for (const part of chunks(deletes, DELETE_CHUNK)) {
        const { error } = await db()
          .from(table.name)
          .delete()
          .in(column, part.map((row) => row[column] as string))
        if (error) throw new Error(`${table.name} : ${error.message}`)
      }
    } else {
      const [first, second] = table.key
      const groups = new Map<string, string[]>()
      for (const row of deletes) {
        const group = groups.get(row[first] as string) ?? []
        group.push(row[second] as string)
        groups.set(row[first] as string, group)
      }
      for (const [value, ids] of groups) {
        for (const part of chunks(ids, DELETE_CHUNK)) {
          const { error } = await db().from(table.name).delete().eq(first, value).in(second, part)
          if (error) throw new Error(`${table.name} : ${error.message}`)
        }
      }
    }
  }
}

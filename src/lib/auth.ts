import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabaseConfigured } from '../utils/supabase/client'
import { db } from './remote'

/** undefined = vérification en cours, null = non connecté. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(supabaseConfigured ? undefined : null)

  useEffect(() => {
    if (!supabaseConfigured) return
    const { data } = db().auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  return session
}

export const signIn = (email: string, password: string) =>
  db().auth.signInWithPassword({ email: email.trim(), password })

export const signOut = () => db().auth.signOut()

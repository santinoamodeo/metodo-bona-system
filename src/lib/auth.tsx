import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase, usernameToEmail } from './supabase'
import type { Profile } from './types'

type AuthState = {
  ready: boolean
  configured: boolean
  session: Session | null
  profile: Profile | null
  error: string | null
  signIn: (username: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

const PROFILE_KEY = 'metodo-bona-profile'

function readCachedProfile(userId: string) {
  try {
    const raw = localStorage.getItem(PROFILE_KEY)
    if (!raw) return null
    const profile = JSON.parse(raw) as Profile
    return profile.id === userId ? profile : null
  } catch {
    return null
  }
}

async function loadProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null
  try {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (error) throw error
    if (data) localStorage.setItem(PROFILE_KEY, JSON.stringify(data))
    return data as Profile | null
  } catch (err) {
    const cached = readCachedProfile(userId)
    if (cached) return cached
    throw err
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) {
      setReady(true)
      return
    }

    let cancelled = false

    supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return
      setSession(data.session)
      if (data.session?.user) {
        try {
          setProfile(await loadProfile(data.session.user.id))
        } catch (err) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar el perfil')
        }
      }
      setReady(true)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next?.user) {
        setProfile(null)
        return
      }
      loadProfile(next.user.id)
        .then((nextProfile) => {
          if (!cancelled) setProfile(nextProfile)
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : 'No se pudo cargar el perfil')
        })
    })

    return () => {
      cancelled = true
      listener.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      ready,
      configured: isSupabaseConfigured,
      session,
      profile,
      error,
      async signIn(username, password) {
        if (!supabase) throw new Error('Falta configurar Supabase')
        setError(null)
        const { data, error: signError } = await supabase.auth.signInWithPassword({
          email: usernameToEmail(username),
          password,
        })
        if (signError) throw new Error('Usuario o contraseña incorrectos')
        if (!data.user) throw new Error('No se pudo iniciar sesión')
        const nextProfile = await loadProfile(data.user.id)
        if (!nextProfile) {
          await supabase.auth.signOut()
          throw new Error('Esta cuenta todavía no está habilitada')
        }
        setProfile(nextProfile)
        setSession(data.session)
      },
      async signOut() {
        if (!supabase) return
        await supabase.auth.signOut()
        localStorage.removeItem(PROFILE_KEY)
        setProfile(null)
        setSession(null)
      },
    }),
    [ready, session, profile, error],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fuera de AuthProvider')
  return ctx
}

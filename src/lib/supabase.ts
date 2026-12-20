import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('YOUR_PROJECT'))

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: window.localStorage,
      },
    })
  : null

export const EMAIL_DOMAIN = 'users.metodobona.app'

export function usernameToEmail(username: string) {
  return `${username.trim().toLowerCase()}@${EMAIL_DOMAIN}`
}

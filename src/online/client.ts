import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Online when the Supabase settings are present (on the live site); test mode otherwise. */
export const ONLINE = !!(url && key)
export const sb: SupabaseClient = ONLINE ? createClient(url!, key!) : (null as unknown as SupabaseClient)

/** Turns a database error into the plain sentence our functions raise. */
export function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

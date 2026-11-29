import { supabaseFetchOptions } from "@/lib/supabase/auth-refresh-fetch"
import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { getPublicEnv } from "@/lib/env"

export async function createClient() {
  const cookieStore = await cookies()
  const env = getPublicEnv()

  return createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    ...supabaseFetchOptions(),
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // ignored in server components
        }
      },
    },
  })
}

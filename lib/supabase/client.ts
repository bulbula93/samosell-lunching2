import { supabaseFetchOptions } from "@/lib/supabase/auth-refresh-fetch"
import { createBrowserClient } from "@supabase/ssr"
import { getPublicEnv } from "@/lib/env"

export function createClient() {
  const env = getPublicEnv()
  return createBrowserClient(env.supabaseUrl, env.supabasePublishableKey, supabaseFetchOptions())
}

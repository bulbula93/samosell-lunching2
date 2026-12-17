"use server"

import { revalidatePath } from "next/cache"
import { normalizeSizePreferences } from "@/lib/size-preferences"
import { createClient } from "@/lib/supabase/server"

export async function saveSizePreferencesAction(values: string[]): Promise<{ ok: boolean; message: string }> {
  const sizes = normalizeSizePreferences(values)
  if (Array.isArray(values) && values.length > 0 && sizes.length === 0) return { ok: false, message: "არჩეული ზომები არასწორია." }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, message: "სესია დასრულდა. თავიდან შედი ანგარიშში." }

  const { error } = sizes.length > 0
    ? await supabase.from("user_size_preferences").upsert({ user_id: user.id, sizes, updated_at: new Date().toISOString() })
    : await supabase.from("user_size_preferences").delete().eq("user_id", user.id)
  if (error) {
    console.error("size_preferences_save_failed", error.message)
    return { ok: false, message: "ზომები ვერ შეინახა. სცადე ხელახლა." }
  }
  revalidatePath("/dashboard/profile")
  return { ok: true, message: sizes.length > 0 ? "ზომები შენახულია." : "ზომები გასუფთავდა." }
}

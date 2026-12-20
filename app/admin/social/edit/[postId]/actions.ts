"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireAdminUser } from "@/lib/auth"
import { isUuid } from "@/lib/moderation"
import { MediaPrepareError } from "@/lib/social/media"
import { cancelPlannedPost, editPostCaption, PolicyDeniedError, replacePostListings } from "@/lib/social/orchestrator"
import { currentSocialRuntime } from "@/lib/social/runtime"
import { SocialStoreError } from "@/lib/social/store"
import { createSocialMediaPreparer, createSocialStoryPreparer } from "@/lib/social/supabase-media"
import { createSocialStore } from "@/lib/social/supabase-store"

async function start(formData: FormData) {
  const { user } = await requireAdminUser("/dashboard")
  const postId = String(formData.get("postId") ?? "")
  const version = Number(formData.get("version"))
  if (!isUuid(postId) || !Number.isInteger(version) || version < 1) redirect("/admin/social?error=invalid_input")
  const runtime = currentSocialRuntime()
  const store = createSocialStore(runtime)
  if (!store) redirect(`/admin/social?error=${encodeURIComponent(runtime.backendReason)}`)
  return { user, postId, version, ctx: { store, runtime, prepareMedia: createSocialMediaPreparer(runtime), prepareStory: createSocialStoryPreparer(runtime) } }
}
function errorCode(error: unknown) {
  if (error instanceof PolicyDeniedError) return error.reason
  if (error instanceof SocialStoreError || error instanceof MediaPrepareError) return error.code
  return "action_failed"
}
function back(postId: string, type: "ok" | "error", code: string): never {
  revalidatePath("/admin/social")
  revalidatePath("/admin/picks")
  redirect(`/admin/social/edit/${postId}?${type}=${encodeURIComponent(code)}`)
}

export async function replaceListingsAction(formData: FormData) {
  const { user, postId, version, ctx } = await start(formData)
  const ids = formData.getAll("listingId").map(String)
  if (ids.length === 0) back(postId, "error", "nothing_selected")
  if (!ids.every(isUuid)) back(postId, "error", "invalid_input")
  let error: string | null = null
  try { await replacePostListings(ctx, postId, version, ids, user.id) } catch (e) { error = errorCode(e) }
  back(postId, error ? "error" : "ok", error ?? "listings_replaced")
}

export async function saveCaptionAction(formData: FormData) {
  const { user, postId, version, ctx } = await start(formData)
  const caption = String(formData.get("caption") ?? "").replace(/\r\n/g, "\n").trim()
  if (caption.length < 1 || caption.length > 2200) back(postId, "error", "caption_length")
  let error: string | null = null
  try { await editPostCaption(ctx, postId, version, caption, user.id) } catch (e) { error = errorCode(e) }
  back(postId, error ? "error" : "ok", error ?? "caption_saved")
}

export async function cancelPostAction(formData: FormData) {
  const { user, postId, version, ctx } = await start(formData)
  let error: string | null = null
  try { await cancelPlannedPost(ctx, postId, version, user.id) } catch (e) { error = errorCode(e) }
  if (error) back(postId, "error", error)
  revalidatePath("/admin/social")
  redirect("/admin/social?ok=planned_post_cancelled")
}

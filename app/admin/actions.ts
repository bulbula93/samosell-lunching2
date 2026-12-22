"use server"

import { revalidatePath } from "next/cache"
import { invalidatePublicMarketplace } from "@/lib/public-marketplace-invalidation"
import { redirect } from "next/navigation"
import { requireAdminUser } from "@/lib/auth"
import { isUuid } from "@/lib/moderation"

const NOTE_MAX_LENGTH = 2000

function adminErrorMessage(message: string) {
  switch (message) {
    case "not_authenticated":
      return "საჭიროა ავტორიზაცია."
    case "not_authorized":
      return "ამ მოქმედებისთვის ადმინისტრატორის უფლებაა საჭირო."
    case "listing_not_found":
      return "განცხადება ვერ მოიძებნა."
    case "listing_not_hideable":
      return "ამ სტატუსის განცხადების დამალვა ამ მოქმედებით შეუძლებელია."
    case "listing_not_restorable":
      return "განცხადება აღსადგენ მდგომარეობაში არ არის."
    case "listing_restore_state_missing":
      return "აღდგენის წინა სტატუსი audit history-ში ვერ მოიძებნა."
    case "seller_suspended":
      return "შეზღუდული გამყიდველის განცხადების აღდგენა ჯერ შეუძლებელია."
    case "user_not_found":
      return "მომხმარებელი ვერ მოიძებნა."
    case "cannot_suspend_self":
      return "საკუთარი ადმინისტრატორის ანგარიშის შეზღუდვა შეუძლებელია."
    case "cannot_suspend_admin":
      return "სხვა ადმინისტრატორის შეზღუდვა ამ პანელიდან დაბლოკილია."
    case "cannot_change_self_verification":
      return "საკუთარი seller verification-ის შეცვლა ამ პანელიდან დაბლოკილია."
    case "user_already_suspended":
      return "მომხმარებელი უკვე შეზღუდულია."
    case "user_not_suspended":
      return "მომხმარებელი შეზღუდული არ არის."
    case "seller_already_verified":
      return "გამყიდველი უკვე ვერიფიცირებულია."
    case "seller_not_verified":
      return "გამყიდველი ვერიფიცირებული არ არის."
    case "admin_note_too_long":
      return "ადმინისტრატორის შენიშვნა მაქსიმუმ 2000 სიმბოლო უნდა იყოს."
    case "invalid_category":
      return "აირჩიე არსებული განყოფილება."
    case "invalid_gender":
      return "აირჩიე სწორი სქესი/სექცია."
    default:
      return "მოქმედება ვერ შესრულდა."
  }
}

function withFlash(path: string, message: string, type: "ok" | "error" = "ok") {
  const url = new URL(path, "https://samosell.local")
  url.searchParams.set(type, message)
  return `${url.pathname}${url.search}`
}

function safeNote(formData: FormData) {
  return String(formData.get("adminNote") || "").trim()
}

export async function adminListingAction(formData: FormData) {
  const listingId = String(formData.get("listingId") || "")
  const action = String(formData.get("decision") || "")
  const note = safeNote(formData)
  const adminPath = "/admin/listings"

  if (!isUuid(listingId) || !["hide", "restore"].includes(action) || note.length > NOTE_MAX_LENGTH) {
    redirect(withFlash(adminPath, "მოქმედების მონაცემები არასწორია.", "error"))
  }

  const { supabase } = await requireAdminUser("/dashboard")
  const { error } = await supabase.rpc("admin_manage_listing", {
    p_listing_id: listingId,
    p_action: action,
    p_note: note,
  })

  if (error) {
    redirect(withFlash(adminPath, adminErrorMessage(error.message), "error"))
  }

  invalidatePublicMarketplace()
  revalidatePath("/")
  revalidatePath("/catalog")
  revalidatePath("/admin")
  revalidatePath("/admin/listings")
  revalidatePath("/admin/audit")

  redirect(
    withFlash(
      adminPath,
      action === "hide" ? "განცხადება დამალულია." : "განცხადება აღდგენილია.",
    ),
  )
}

const BULK_HIDE_MAX = 100

/** Hide every selected listing through the same audited, admin-only RPC as the single-listing button. */
export async function adminBulkHideListingsAction(formData: FormData) {
  const ids = [...new Set(formData.getAll("listingIds").map(String))]
  const filters = new URLSearchParams()
  const q = String(formData.get("q") || "").trim().slice(0, 80)
  const status = String(formData.get("status") || "")
  if (q) filters.set("q", q)
  if (/^[a-z_]{1,20}$/.test(status) && status !== "all") filters.set("status", status)
  const adminPath = filters.size ? `/admin/listings?${filters}` : "/admin/listings"

  if (!ids.length || ids.length > BULK_HIDE_MAX || !ids.every(isUuid)) {
    redirect(withFlash(adminPath, "მონიშნე მინიმუმ ერთი განცხადება (მაქსიმუმ 100).", "error"))
  }

  const { supabase } = await requireAdminUser("/dashboard")
  let hidden = 0
  let firstError = ""
  for (const id of ids) {
    const { error } = await supabase.rpc("admin_manage_listing", {
      p_listing_id: id,
      p_action: "hide",
      p_note: "",
    })
    if (error) firstError ||= adminErrorMessage(error.message)
    else hidden += 1
  }

  if (hidden) {
    invalidatePublicMarketplace()
    revalidatePath("/")
    revalidatePath("/catalog")
    revalidatePath("/admin")
    revalidatePath("/admin/listings")
    revalidatePath("/admin/audit")
  }

  redirect(
    firstError
      ? withFlash(adminPath, `დაიმალა ${hidden}, ვერ დაიმალა ${ids.length - hidden}. ${firstError}`, "error")
      : withFlash(adminPath, `დაიმალა ${hidden} განცხადება.`),
  )
}

const LISTING_GENDERS = ["women", "men", "unisex", "kids"] as const

/** Move a listing to the correct section (category) and gender — audited, admin-only (RPC re-checks). */
export async function adminReclassifyListingAction(formData: FormData) {
  const listingId = String(formData.get("listingId") || "")
  const categoryId = Number(formData.get("categoryId"))
  const gender = String(formData.get("gender") || "")
  const note = safeNote(formData)
  const adminPath = "/admin/listings"

  if (!isUuid(listingId) || !Number.isSafeInteger(categoryId) || categoryId <= 0 || !(LISTING_GENDERS as readonly string[]).includes(gender) || note.length > NOTE_MAX_LENGTH) {
    redirect(withFlash(adminPath, "მოქმედების მონაცემები არასწორია.", "error"))
  }

  const { supabase } = await requireAdminUser("/dashboard")
  const { data, error } = await supabase.rpc("admin_reclassify_listing", {
    p_listing_id: listingId,
    p_category_id: categoryId,
    p_gender: gender,
    p_note: note,
  })

  if (error) {
    redirect(withFlash(adminPath, adminErrorMessage(error.message), "error"))
  }

  invalidatePublicMarketplace()
  revalidatePath("/")
  revalidatePath("/catalog")
  revalidatePath("/admin/listings")
  revalidatePath("/admin/audit")

  redirect(withFlash(adminPath, data === "unchanged" ? "განყოფილება უკვე ასეა მითითებული." : "განყოფილება შეიცვალა."))
}

export async function adminUserAction(formData: FormData) {
  const userId = String(formData.get("userId") || "")
  const action = String(formData.get("decision") || "")
  const note = safeNote(formData)
  const requestedReturnPath = String(formData.get("returnPath") || "")
  const adminPath = requestedReturnPath === "/admin/stores" ? "/admin/stores" : "/admin/users"

  if (
    !isUuid(userId) ||
    !["suspend", "restore", "verify", "unverify"].includes(action) ||
    note.length > NOTE_MAX_LENGTH
  ) {
    redirect(withFlash(adminPath, "მოქმედების მონაცემები არასწორია.", "error"))
  }

  const { supabase } = await requireAdminUser("/dashboard")
  const { error } = await supabase.rpc("admin_manage_user", {
    p_user_id: userId,
    p_action: action,
    p_note: note,
  })

  if (error) {
    redirect(withFlash(adminPath, adminErrorMessage(error.message), "error"))
  }

  invalidatePublicMarketplace()
  revalidatePath("/")
  revalidatePath("/catalog")
  revalidatePath("/admin")
  revalidatePath("/admin/users")
  revalidatePath("/admin/stores")
  revalidatePath("/admin/listings")
  revalidatePath("/admin/audit")

  const message =
    action === "suspend"
      ? "მომხმარებელი შეიზღუდა და მისი აქტიური/დაჯავშნილი განცხადებები დაარქივდა."
      : action === "restore"
        ? "მომხმარებელს შეზღუდვა მოეხსნა. განცხადებები ავტომატურად არ გამოქვეყნებულა."
        : action === "verify"
          ? "გამყიდველი ვერიფიცირებულია."
          : "გამყიდველის ვერიფიკაცია მოხსნილია."

  redirect(withFlash(adminPath, message))
}

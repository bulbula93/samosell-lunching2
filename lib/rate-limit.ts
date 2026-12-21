import type { SupabaseClient } from "@supabase/supabase-js"

const ACTION_RULES = {
  payment_create: { windowSeconds: 3600, maxHits: 10, label: "გადახდის შეკვეთის შექმნა" },
  payment_refund: { windowSeconds: 3600, maxHits: 5, label: "თანხის დაბრუნების მოთხოვნა" },
  listing_create: {
    windowSeconds: 60 * 60,
    maxHits: 12,
    label: "განცხადებების შექმნა",
  },
  // Stores fill their catalog in one sitting. Same counter as listing_create.
  listing_create_store: {
    windowSeconds: 60 * 60,
    maxHits: 60,
    label: "განცხადებების შექმნა",
    counter: "listing_create",
  },
  brand_create: {
    windowSeconds: 60 * 60,
    maxHits: 12,
    label: "ახალი ბრენდების დამატება",
  },
  listing_upload: {
    windowSeconds: 60 * 60,
    maxHits: 60,
    label: "განცხადების სურათების ატვირთვა",
  },
  listing_status_update: {
    windowSeconds: 10 * 60,
    maxHits: 30,
    label: "განცხადების სტატუსის შეცვლა",
  },
  order_status_update: {
    windowSeconds: 10 * 60,
    maxHits: 30,
    label: "შეკვეთის სტატუსის შეცვლა",
  },
  chat_start: {
    windowSeconds: 10 * 60,
    maxHits: 20,
    label: "ახალი ჩატის დაწყება",
  },
  chat_commerce: {
    windowSeconds: 10 * 60,
    maxHits: 20,
    label: "ჩათის სავაჭრო მოქმედებები",
  },
  listing_report: {
    windowSeconds: 60 * 60,
    maxHits: 10,
    label: "რეპორტების გაგზავნა",
  },
  push_subscription: {
    windowSeconds: 10 * 60,
    maxHits: 30,
    label: "push subscription-ის განახლება",
  },
  listing_delete: {
    windowSeconds: 60 * 60,
    maxHits: 6,
    label: "განცხადებების წაშლა",
  },
  story_upload: {
    windowSeconds: 60 * 60,
    maxHits: 20,
    label: "Story ფაილების ატვირთვა",
  },
  support_contact: {
    windowSeconds: 60 * 60,
    maxHits: 5,
    label: "მხარდაჭერისთვის წერილების გაგზავნა",
  },
} as const

type RateLimitRule = { windowSeconds: number; maxHits: number; label: string; counter?: string }
type RateLimitAction = keyof typeof ACTION_RULES

type RateLimitResult = {
  allowed: boolean
  current_count: number
  limit_count: number
  retry_after_seconds: number
}

function formatRetry(seconds: number) {
  if (seconds <= 0) return "რამდენიმე წამში"
  if (seconds < 60) return `${seconds} წამში`
  const minutes = Math.ceil(seconds / 60)
  if (minutes < 60) return `${minutes} წუთში`
  const hours = Math.ceil(minutes / 60)
  return `${hours} საათში`
}

export async function enforceRateLimit(supabase: SupabaseClient, action: RateLimitAction) {
  const rule: RateLimitRule = ACTION_RULES[action]
  const { data, error } = await supabase
    .rpc("consume_action_rate_limit", {
      p_action: rule.counter ?? action,
      p_window_seconds: rule.windowSeconds,
      p_max_hits: rule.maxHits,
    })
    .single()

  if (error) {
    if (error.message.includes("consume_action_rate_limit")) {
      throw new Error("rate limiting ჯერ არ არის ჩართული. გაუშვი supabase/11_trust_conversion_hardening.sql და სცადე ხელახლა.")
    }
    throw error
  }

  const payload = data as RateLimitResult | null

  if (!payload?.allowed) {
    throw new Error(`ძალიან ბევრი მოთხოვნა იყო: ${rule.label}. სცადე ხელახლა ${formatRetry(payload?.retry_after_seconds ?? 60)}.`)
  }
}

export async function enforceListingCreateLimit(supabase: SupabaseClient, userId: string) {
  // An unknown account type gets the stricter limit.
  const { data } = await supabase.from("profiles").select("seller_type").eq("id", userId).maybeSingle()
  if (data?.seller_type !== "store") return enforceRateLimit(supabase, "listing_create")
  try {
    await enforceRateLimit(supabase, "listing_create_store")
  } catch (error) {
    // The database does not know the store limit (migration missing or rolled
    // back): keep publishing possible under the old limit.
    const message = error && typeof error === "object" && "message" in error ? String(error.message) : ""
    if (!message.includes("bad_rate_limit_arguments")) throw error
    await enforceRateLimit(supabase, "listing_create")
  }
}

"use client"

import { useEffect, useState } from "react"
import { isReadOnlyPreview } from "@/lib/preview-read-only"
import { createClient } from "@/lib/supabase/client"

// Supabase accepts one confirmation email a minute for the same address.
const COOLDOWN_SECONDS = 60

export default function ResendConfirmation({ email, nextPath, justSent = false }: { email: string; nextPath: string; justSent?: boolean }) {
  const [waitSeconds, setWaitSeconds] = useState(justSent ? COOLDOWN_SECONDS : 0)
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (waitSeconds <= 0) return
    const timer = window.setTimeout(() => setWaitSeconds((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [waitSeconds])

  async function resend() {
    if (sending || waitSeconds > 0 || isReadOnlyPreview()) return
    setSending(true)
    setStatus(null)
    try {
      const { error } = await createClient().auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}&flow=email_signup` },
      })
      if (!error) {
        // Supabase answers the same for an unknown address, so promise nothing more.
        setStatus({ ok: true, text: "მოთხოვნა გაიგზავნა. წერილი რამდენიმე წუთში უნდა მოვიდეს. გამოიყენე ყველაზე ახალი წერილი." })
        setWaitSeconds(COOLDOWN_SECONDS)
      } else if (error.status === 429) {
        setStatus({ ok: false, text: "წერილი ცოტა ხნის წინ გაიგზავნა. მოიცადე და სცადე თავიდან." })
        setWaitSeconds(COOLDOWN_SECONDS)
      } else {
        setStatus({ ok: false, text: "წერილი ვერ გაიგზავნა. სცადე ცოტა ხანში." })
      }
    } catch {
      setStatus({ ok: false, text: "წერილი ვერ გაიგზავნა. შეამოწმე ინტერნეტი და სცადე თავიდან." })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-2 text-sm leading-6">
      <p>წერილი არ მოგივიდა? შეამოწმე სპამის საქაღალდე, Gmail-ში კი „Promotions“-ც.</p>
      <button type="button" onClick={resend} disabled={sending || waitSeconds > 0}
        className="min-h-11 w-full rounded-2xl border border-brand/30 bg-white px-4 font-bold text-brand disabled:opacity-60">
        {sending ? "იგზავნება..." : waitSeconds > 0 ? `თავიდან გაგზავნა ${waitSeconds} წამში` : "გაგზავნე თავიდან"}
      </button>
      {status ? <p role="status" className={status.ok ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>{status.text}</p> : null}
    </div>
  )
}

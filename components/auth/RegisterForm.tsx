"use client"

import { useRouter } from "next/navigation"
import Link from "next/link"
import { useState } from "react"
import { createClient } from "@/lib/supabase/client"
import ResendConfirmation from "@/components/auth/ResendConfirmation"
import SocialAuthButtons from "@/components/auth/SocialAuthButtons"
import { wantsListingChat } from "@/lib/resume-chat"
import { getRegistrationContinuePath, isStoreSetupPath } from "@/lib/store-onboarding"
import { isReadOnlyPreview } from "@/lib/preview-read-only"
import { isWeakPasswordError, WEAK_PASSWORD_MESSAGE } from "@/lib/auth-errors"
import { suggestEmailFix } from "@/lib/email-typo"

const USERNAME_TAKEN = "ეს მომხმარებლის სახელი დაკავებულია. აირჩიე სხვა, ან ველი ცარიელი დატოვე. თუ უკვე დარეგისტრირდი, შედი ანგარიშში."

export default function RegisterForm({ nextPath }: { nextPath?: string }) {
  const supabase = createClient()
  const router = useRouter()

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [passwordConfirm, setPasswordConfirm] = useState("")
  const passwordMismatch = passwordConfirm.length > 0 && passwordConfirm !== password
  const [username, setUsername] = useState("")
  const [fullName, setFullName] = useState("")
  const [sellerType, setSellerType] = useState<"individual" | "store">(() => isStoreSetupPath(nextPath) ? "store" : "individual")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [sentTo, setSentTo] = useState("")
  const [loading, setLoading] = useState(false)
  // The address the visitor chose to keep after the typo hint, so a second
  // press registers it as typed.
  const [keptEmail, setKeptEmail] = useState("")
  const emailFix = suggestEmailFix(email)
  const wantsToMessage = wantsListingChat(nextPath)
  const continuePath = getRegistrationContinuePath(sellerType, nextPath)

  // Only a hint for the visitor: the database constraint stays the authority, so
  // a failed lookup must never block registration.
  async function isUsernameTaken(value: string) {
    try {
      const { data } = await supabase.from("profiles").select("id").eq("username", value).limit(1)
      return Array.isArray(data) && data.length > 0
    } catch {
      return false
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    if (isReadOnlyPreview()) {
      setError("ეს Preview მხოლოდ სანახავადაა — რეგისტრაცია გამორთულია")
      return
    }
    if (password !== passwordConfirm) {
      setError("პაროლები არ ემთხვევა. ჩაწერე ორივე ველში ერთი და იგივე პაროლი.")
      return
    }
    // A mistyped provider (gmai.com, gamil.com) gets a confirmation email that
    // never arrives. Stop once and ask; a second press keeps the address.
    if (emailFix && keptEmail !== email.trim()) {
      setKeptEmail(email.trim())
      setError(`ელფოსტა გადაამოწმე: იქნებ ${emailFix} გულისხმობდი? თუ მისამართი სწორია, კიდევ ერთხელ დააჭირე რეგისტრაციას.`)
      return
    }
    setLoading(true)
    setError("")
    setSuccess("")

    try {
      const requestedUsername = username.trim()
      if (requestedUsername && await isUsernameTaken(requestedUsername)) {
        setError(USERNAME_TAKEN)
        return
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(continuePath)}&flow=email_signup`,
          data: {
            username: requestedUsername || undefined,
            full_name: fullName.trim(),
            seller_type: sellerType,
          },
        },
      })

      if (error) {
        const message = error.message.toLowerCase()
        if (error.status === 429 || message.includes("rate limit") || message.includes("security purposes")) {
          setError("დადასტურების წერილების ლიმიტი დროებით ამოიწურა. სცადე Google-ით რეგისტრაცია ან რამდენიმე წუთში თავიდან.")
        } else if (isWeakPasswordError(error)) {
          setError(WEAK_PASSWORD_MESSAGE)
        } else if (message.includes("already registered")) {
          setError("ეს ელფოსტა უკვე დარეგისტრირებულია. შედი ანგარიშში ან აღადგინე პაროლი.")
        } else if (message.includes("database error")) {
          // The profile could not be created. With a chosen username the usual
          // cause is that someone took it between the check and the signup.
          setError(requestedUsername ? USERNAME_TAKEN : "რეგისტრაცია ვერ დასრულდა — სცადე ხელახლა")
        } else {
          setError(error.message)
        }
        setLoading(false)
        return
      }

      if (data?.session) { router.push(continuePath); router.refresh(); return }
      // Supabase answers a signup for an already-confirmed email with no error,
      // no session and a user without identities, and sends no email. Without
      // this check the user waits for a confirmation email that never comes.
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError("ეს ელფოსტა უკვე დარეგისტრირებულია. შედი ანგარიშში ან, თუ პაროლი დაგავიწყდა, აღადგინე.")
        return
      }
      setSentTo(email.trim())
      setSuccess(
        sellerType === "store"
          ? "დაადასტურე ანგარიში ელფოსტაზე გამოგზავნილი ბმულით — შემდეგ მაღაზიის შექმნას კონსტრუქტორში გააგრძელებ"
          : "გადაამოწმე ელფოსტა და დაადასტურე ანგარიში გამოგზავნილი ბმულით"
      )
    } catch {
      setError("რეგისტრაცია ვერ დასრულდა — სცადე ხელახლა")
    } finally {
      setLoading(false)
    }
  }

  // The account exists now. Showing the form again would invite a second
  // signup, which reports the visitor's own username as taken.
  if (success && sentTo) {
    return (
      <div className="space-y-4">
        <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
          <p role="status" className="font-bold">{success}</p>
          <p>წერილი გაიგზავნა აქ: <strong className="break-all">{sentTo}</strong></p>
          <ResendConfirmation email={sentTo} nextPath={continuePath} justSent />
          <button type="button" onClick={() => { setSuccess(""); setSentTo(""); setUsername("") }}
            className="min-h-11 font-bold underline underline-offset-4">
            მისამართი შეცდომითაა? შეცვალე
          </button>
        </div>
        <p className="text-center text-sm text-text-soft">უკვე დაადასტურე?{" "}
          <Link href={`/login?next=${encodeURIComponent(continuePath)}`} className="font-black text-[#f06f16] underline underline-offset-4">შესვლა →</Link>
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {sellerType === "individual" ? (
        <div className="space-y-2">
          <p className="rounded-2xl border border-brand/20 bg-brand-soft/50 p-3 text-sm font-bold text-brand">
            პირადი ანგარიში — ყიდვა და გაყიდვა
            <span className="mt-1 block text-xs font-normal leading-5 text-text-soft">
              {wantsToMessage ? "შექმენი ანგარიში, რომ გამყიდველს მისწერო." : "ერთი ანგარიში ნივთის საყიდლადაც და გასაყიდადაც."}
            </span>
          </p>
          <button type="button" onClick={() => { setSellerType("store"); setError(""); setSuccess("") }}
            className="text-xs font-bold text-brand underline underline-offset-4">
            მაღაზიის გახსნა
          </button>
        </div>
      ) : (
        <fieldset disabled={loading} className="space-y-3">
          <legend className="mb-3 text-sm font-bold text-brand">ანგარიშის ტიპი</legend>
          <div className="grid grid-cols-2 gap-3">
            {([
              { value: "individual", label: "პირადი ანგარიში", hint: "ყიდვა და გაყიდვა" },
              { value: "store", label: "მაღაზია", hint: "ბრენდი ან ონლაინ მაღაზია" },
            ] as const).map(({ value, label, hint }) => (
              <label key={value} className={`cursor-pointer rounded-2xl border p-3 transition focus-within:ring-2 focus-within:ring-brand/30 ${sellerType === value ? "border-brand/35 bg-brand-soft/50" : "border-line bg-white hover:border-brand/25"}`}>
                <input type="radio" name="seller-type" value={value} checked={sellerType === value}
                  onChange={() => { setSellerType(value); setError(""); setSuccess("") }} className="mb-2 h-4 w-4 accent-brand" />
                <span className="block text-sm font-bold text-brand">{label}</span>
                <span className="mt-1 block text-xs leading-5 text-text-soft">{hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {sellerType === "store" ? <p className="rounded-2xl bg-[#fff8f0] p-4 text-sm leading-6 text-text-soft">შექმენი ანგარიში — შემდეგ შენს მაღაზიას კონსტრუქტორში ააწყობ, დაამატებ ქავერს, ლოგოს და საკონტაქტო ინფორმაციას<span className="mt-2 block text-xs leading-5">ანგარიშს ერთდროულად ერთი ტიპი აქვს: შენი ყველა განცხადება მაღაზიის სახელით გამოჩნდება. პროფილში შეგიძლია ფიზიკურ პირზე გადახვიდე — მაღაზია დაიმალება, არ წაიშლება და დაბრუნებისას ისევ ისე აღდგება.</span></p> : null}
      <SocialAuthButtons mode="register" nextPath={continuePath} />

      <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="register-name" className="mb-2 block text-sm font-semibold">{sellerType === "store" ? "მაღაზიის სახელი" : "სრული სახელი"}</label>
        <input
          id="register-name"
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="h-12 w-full rounded-2xl border border-neutral-300 px-4 outline-none"
          placeholder={sellerType === "store" ? "ჩემი მაღაზია" : "გიორგი"}
        />
      </div>

      <div>
        <label htmlFor="register-username" className="mb-2 block text-sm font-semibold">მომხმარებლის სახელი</label>
        <input
          id="register-username"
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="h-12 w-full rounded-2xl border border-neutral-300 px-4 outline-none"
          placeholder="zuka_style"
        />
      </div>

      <div>
        <label htmlFor="register-email" className="mb-2 block text-sm font-semibold">ელფოსტა</label>
        <input
          id="register-email"
          autoComplete="email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-12 w-full rounded-2xl border border-neutral-300 px-4 outline-none"
          placeholder="you@example.com"
          aria-describedby={emailFix ? "register-email-hint" : undefined}
        />
        {emailFix ? (
          <p id="register-email-hint" className="mt-2 text-xs leading-5 text-brand">
            იქნებ გულისხმობდი <strong className="break-all">{emailFix}</strong>?{" "}
            <button type="button" onClick={() => { setEmail(emailFix); setError("") }}
              className="min-h-8 font-bold underline underline-offset-4">
              გაასწორე
            </button>
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="register-password" className="mb-2 block text-sm font-semibold">პაროლი</label>
        <input
          id="register-password"
          autoComplete="new-password"
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-12 w-full rounded-2xl border border-neutral-300 px-4 outline-none"
          placeholder="მინიმუმ 6 სიმბოლო"
        />
      </div>

      <div>
        <label htmlFor="register-password-confirm" className="mb-2 block text-sm font-semibold">გაიმეორე პაროლი</label>
        <input
          id="register-password-confirm"
          autoComplete="new-password"
          type="password"
          required
          minLength={6}
          value={passwordConfirm}
          onChange={(e) => setPasswordConfirm(e.target.value)}
          aria-invalid={passwordMismatch}
          aria-describedby={passwordMismatch ? "register-password-confirm-hint" : undefined}
          className={`h-12 w-full rounded-2xl border px-4 outline-none ${passwordMismatch ? "border-red-400" : "border-neutral-300"}`}
          placeholder="ჩაწერე იგივე პაროლი"
        />
        {passwordMismatch ? (
          <p id="register-password-confirm-hint" className="mt-2 text-xs text-red-600">პაროლები არ ემთხვევა</p>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={loading}
        className="h-12 w-full rounded-2xl bg-black px-6 font-semibold text-white disabled:opacity-60"
      >
        {loading ? "იტვირთება..." : sellerType === "store" ? "შექმენი ანგარიში და გააგრძელე" : "რეგისტრაცია"}
      </button>
      </form>
      <p className="pt-3 text-center text-sm text-text-soft">უკვე გაქვს ანგარიში?{" "}
        <Link href={`/login?next=${encodeURIComponent(continuePath)}`} className="font-black text-[#f06f16] underline underline-offset-4">შესვლა →</Link>
      </p>
    </div>
  )
}

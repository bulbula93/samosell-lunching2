import type { Metadata } from "next"
import { redirect } from "next/navigation"
import AuthCard from "@/components/auth/AuthCard"
import LoginForm from "@/components/auth/LoginForm"
import { getSafeAuthRedirectPath } from "@/lib/auth-redirect"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = {
  title: "შესვლა",
  robots: { index: false, follow: false },
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{
    next?: string | string[]
    error?: string | string[]
    password_reset?: string | string[]
  }>
}) {
  const params = (await searchParams) ?? {}
  const next = getSafeAuthRedirectPath(Array.isArray(params.next) ? params.next[0] : params.next)
  const authError = Array.isArray(params.error) ? params.error[0] : params.error
  const passwordReset = Array.isArray(params.password_reset) ? params.password_reset[0] : params.password_reset

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (user) {
    redirect(next)
  }

  return (
    <AuthCard
      title={
        <>
          <span>გარდერობში </span>
          <span className="text-[#f06f16]">
            შესვლა
          </span>
        </>
      }
      subtitle={next === "/dashboard/listings/new" ? "განცხადების დასამატებლად შედი ანგარიშში. შესვლის შემდეგ ნივთის ფოტოებით დაიწყებ." : (
        <>
          შედი შენს ანგარიშში და მართე განცხადებები,{" "}
          <span className="font-bold text-brand">პროფილი და ჩატები.</span>
        </>
      )}
      altHref={`/register?next=${encodeURIComponent(next)}`}
      altText="ანგარიში არ გაქვს?"
      altLabel="რეგისტრაცია"
    >
      <LoginForm
        nextPath={next}
        confirmationLinkFailed={authError === "email_link_invalid"}
        initialError={
          authError === "oauth_callback_failed"
            ? "სოციალური ავტორიზაცია ვერ დასრულდა. თავიდან სცადე."
            : authError === "email_link_invalid"
              ? "დადასტურების ბმული აღარ მუშაობს: ვადა გაუვიდა ან უფრო ახალი წერილი გამოიგზავნა. თუ უკვე დაადასტურე, უბრალოდ შედი."
              : ""
        }
        initialSuccess={
          passwordReset === "success"
            ? "პაროლი წარმატებით შეიცვალა. ახლა შეგიძლია ახალი პაროლით შეხვიდე."
            : authError === "email_confirmed_login"
              ? "ელფოსტა დადასტურებულია ✓ ახლა შედი შენი ელფოსტითა და პაროლით."
              : ""
        }
      />
    </AuthCard>
  )
}

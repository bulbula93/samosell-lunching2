import type { Metadata } from "next"
import { redirect } from "next/navigation"
import AuthCard from "@/components/auth/AuthCard"
import { wantsListingChat } from "@/lib/resume-chat"
import RegisterForm from "@/components/auth/RegisterForm"
import { getSafeAuthRedirectPath } from "@/lib/auth-redirect"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = {
  title: "რეგისტრაცია",
  robots: { index: false, follow: false },
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string | string[] }>
}) {
  const params = (await searchParams) ?? {}
  const next = getSafeAuthRedirectPath(Array.isArray(params.next) ? params.next[0] : params.next)

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (user) {
    redirect(next)
  }

  return (
    <AuthCard
      title="ახალი ანგარიში"
      subtitle={wantsListingChat(next) ? "შექმენი ანგარიში, რომ გამყიდველს მისწერო. შემდეგ იმავე ნივთზე დაგაბრუნებთ." : "შექმენი ანგარიში და დაიწყე ყიდვა ან გაყიდვა SamoSell-ზე"}
    >
      <RegisterForm nextPath={next} />
    </AuthCard>
  )
}

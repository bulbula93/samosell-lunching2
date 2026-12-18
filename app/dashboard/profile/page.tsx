import Link from "next/link"
import { redirect } from "next/navigation"
import SizePreferencesCard from "@/components/dashboard/SizePreferencesCard"
import { normalizeSizePreferences, sizePreferenceOptions } from "@/lib/size-preferences"
import ProfileForm from "@/components/dashboard/ProfileForm"
import UiPageHeader from "@/components/shared/UiPageHeader"
import { createClient } from "@/lib/supabase/server"
import { loadEditableProfile, loadProfileModeSnapshots } from "@/lib/profile-editor-server"
import { getStoreSetupPath } from "@/lib/store-onboarding"
import { sizeSetupHref } from "@/lib/catalog-my-size"
import { catalogCategoryHref, isCatalogCategory } from "@/lib/catalog-urls"

export default async function DashboardProfilePage({ searchParams }: { searchParams?: Promise<{ setup?: string | string[]; next?: string | string[]; category?: string | string[] }> }) {
  const params = (await searchParams) ?? {}
  const setup = Array.isArray(params.setup) ? params.setup[0] : params.setup
  if (setup === "store") redirect(getStoreSetupPath(Array.isArray(params.next) ? params.next[0] : params.next))
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const sizesOnly = setup === "sizes"
  if (!user) redirect(sizesOnly ? sizeSetupHref(params.category, false) : "/login?next=%2Fdashboard%2Fprofile")
  const [sizesResult, preferencesResult, profileData] = await Promise.all([
    supabase.from("sizes").select("label, group_name"),
    supabase.from("user_size_preferences").select("sizes").eq("user_id", user.id).maybeSingle(),
    sizesOnly ? null : Promise.all([
      loadEditableProfile(supabase, user.id),
      loadProfileModeSnapshots(supabase, user.id),
    ]),
  ])
  // Hidden when it cannot be read, so saving never overwrites sizes the person did not see.
  const showSizes = !sizesResult.error && !preferencesResult.error
  const savedSizes = normalizeSizePreferences(preferencesResult.data?.sizes)
  const groups = sizePreferenceOptions(sizesResult.data ?? [], savedSizes)
  const sizeCard = showSizes && groups.length > 0 ? (
    <SizePreferencesCard groups={groups} initialSizes={savedSizes} expanded={sizesOnly} />
  ) : null

  if (!profileData) {
    const back = isCatalogCategory(params.category) ? catalogCategoryHref(params.category) : "/catalog"
    return (
      <main className="ui-page-shell">
        <div className="ui-page-container max-w-3xl">
          <h1 className="sr-only">ზომების შეყვანა</h1>
          {sizeCard ?? (
            <p role="alert" className="ui-card p-5">
              ზომები ვერ ჩაიტვირთა.{" "}
              <a className="font-bold underline" href={sizeSetupHref(params.category, true)}>სცადე ხელახლა</a>
            </p>
          )}
          <Link className="ui-btn-secondary mt-4" href={back}>← კატალოგში დაბრუნება</Link>
        </div>
      </main>
    )
  }
  const [profile, modeSnapshots] = profileData

  return (
    <main className="ui-page-shell">
      <div className="ui-page-container max-w-5xl">
        <UiPageHeader
          eyebrow="პროფილი"
          title="პროფილის რედაქტირება"
          description="განაახლე ის ინფორმაცია, რომელსაც მყიდველები და გამყიდველები შენს ანგარიშთან ერთად ხედავენ."
        />

      {profile?.username ? (
        <nav aria-label="გამომწერები და გამოწერები" className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link href={`/seller/${encodeURIComponent(profile.username)}/followers`} className="ui-card p-5 transition hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-[0_16px_34px_rgba(7,63,59,0.08)] focus-visible:outline-2 focus-visible:outline-brand">
            <span className="block text-lg font-black text-brand">გამომწერები →</span>
            <span className="mt-1 block text-sm text-text-soft">ვინც შენ გამოგიწერა</span>
          </Link>
          <Link href={`/seller/${encodeURIComponent(profile.username)}/following`} className="ui-card p-5 transition hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-[0_16px_34px_rgba(7,63,59,0.08)] focus-visible:outline-2 focus-visible:outline-brand">
            <span className="block text-lg font-black text-brand">ჩემი გამოწერები →</span>
            <span className="mt-1 block text-sm text-text-soft">მომხმარებლები, რომლებსაც შენ იწერ</span>
          </Link>
        </nav>
      ) : null}

      {sizeCard}

      <div className="mt-6">
        <ProfileForm
        key={profile.seller_type}
        userId={user.id}
        initialProfile={profile}
        modeSnapshots={modeSnapshots}
        />
      </div>
      </div>
    </main>
  )
}

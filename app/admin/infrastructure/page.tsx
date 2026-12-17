import Link from "next/link"
import { requireAdminUser } from "@/lib/auth"
import { readLocalInfrastructure } from "@/lib/infrastructure/monitor"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function InfrastructurePage() {
  await requireAdminUser("/dashboard")
  const metrics = await readLocalInfrastructure()
  return <main className="ui-container ui-section">
    <section className="ui-card p-6">
      <Link href="/admin/system" className="text-brand">System Status</Link>
      <h1 className="mt-3 text-3xl font-black">Infrastructure Monitor</h1>
      <p className="mt-2 text-text-soft">მხოლოდ ლოკალური სატესტო მონაცემები. არ აჩვენებს საიდუმლოებს, მომხმარებლის მონაცემებს ან SQL მოთხოვნების ტექსტს.</p>
      {!metrics && <p role="status" className="mt-4">მონიტორინგი არააქტიურია ან მონაცემები მიუწვდომელია. Production-ზე კავშირი აკრძალულია.</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {metrics?.map(metric => <article key={metric.label} className="ui-card p-4">
          <div className="text-sm text-text-soft">{metric.label}</div>
          <div className="mt-2 text-2xl font-black">{metric.value}</div>
          {!metric.available && <p className="text-sm text-text-soft">მიუწვდომელია</p>}
        </article>)}
      </div>
      <p className="mt-5 text-sm text-text-soft">HTTP სტატისტიკა მხოლოდ pg_net-ის შენარჩუნებულ პასუხებს მოიცავს; Cron წარმატება არ ადასტურებს გარე მოთხოვნის წარმატებას.</p>
    </section>
  </main>
}

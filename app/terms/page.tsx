import type { Metadata } from "next"
import SiteHeader from "@/components/layout/SiteHeader"
import { LEGAL_OPERATOR_NAME, SITE_NAME } from "@/lib/site"
import { buildPageMetadata } from "@/lib/page-metadata"

export const metadata: Metadata = buildPageMetadata({
  title: "წესები და პირობები",
  description: `${SITE_NAME}-ის გამოყენების წესები და პირობები.`,
  path: "/terms",
})

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-neutral-50 text-neutral-900">
      <SiteHeader />
      <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="rounded-[2rem] border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="text-sm font-semibold uppercase tracking-[0.2em] text-neutral-500">იურიდიული ინფორმაცია</div>
          <h1 className="mt-3 text-3xl font-black sm:text-4xl">წესები და პირობები</h1>
          <div className="mt-8 space-y-6 leading-7 text-neutral-700">
            <p>{SITE_NAME}-ზე ანგარიშის შექმნითა და პლატფორმის გამოყენებით ეთანხმები ამ პირობებს.</p>
            <p>
              {SITE_NAME}-ის პლატფორმის ოპერატორია {LEGAL_OPERATOR_NAME}.
            </p>
            <section>
              <h2 className="text-xl font-black text-neutral-900">ანგარიში და პასუხისმგებლობა</h2>
              <p className="mt-2">
                მომხმარებელი პასუხისმგებელია თავისი ანგარიშის უსაფრთხოებაზე, განცხადებების სიზუსტეზე და პლატფორმაზე განთავსებული ინფორმაციის კანონიერებაზე.
              </p>
            </section>
            <section>
              <h2 className="text-xl font-black text-neutral-900">აკრძალული ქცევა</h2>
              <p className="mt-2">
                აკრძალულია ყალბი განცხადებები, სხვად გახდომა, თაღლითური გადახდის მცდელობები, სიძულვილის შემცველი კონტენტი, სპამი და პლატფორმის ტექნიკური ბოროტად გამოყენება.
              </p>
            </section>
            <section>
              <h2 className="text-xl font-black text-neutral-900">კონტენტის მოდერაცია</h2>
              <p className="mt-2">
                {SITE_NAME} იტოვებს უფლებას დამალოს, შეზღუდოს ან წაშალოს განცხადებები და ანგარიშები, რომლებიც არღვევს წესებს ან უქმნის რისკს სხვა მომხმარებლებს.
              </p>
            </section>
            <section>
              <h2 className="text-xl font-black text-neutral-900">განცხადებების პოპულარიზაცია</h2>
              <p className="mt-2">
                აქტიური განცხადების განთავსებით მომხმარებელი {SITE_NAME}-ს აძლევს არაექსკლუზიურ, უსასყიდლო უფლებას, განცხადების ფოტოები, სათაური, ფასი და ქალაქი აჩვენოს {SITE_NAME}-ის საკუთარ სოციალურ გვერდებსა და რეკლამებში, მათ შორის Facebook-ზე, Instagram-სა და TikTok-ზე, მხოლოდ ამ განცხადებისა და პლატფორმის პოპულარიზაციის მიზნით. ასეთ მასალებში არ ქვეყნდება გამყიდველის ტელეფონი, მისამართი ან სხვა საკონტაქტო მონაცემი.
              </p>
              <p className="mt-2">
                სოციალური ქსელის ფორმატისთვის ფოტო შეიძლება ამოიჭრას, შეეცვალოს ზომა ან გაერთიანდეს კოლაჟში ან ვიდეოში, ისე, რომ ნივთის გარეგნობა და მდგომარეობა არ დამახინჯდეს. თუ ფოტოზე ადამიანის სახე ჩანს, სარეკლამო მასალაში სახეს დავფარავთ ან ასეთ ფოტოს არ გამოვიყენებთ.
              </p>
              <p className="mt-2">
                წაშლილი ან გაყიდული განცხადება ახალ სარეკლამო მასალებში აღარ გამოიყენება. თუ არ გსურს, რომ შენი განცხადება პოპულარიზაციაში გამოჩნდეს, მოგვწერე კონტაქტის გვერდიდან და მას მომავალ მასალებში აღარ გამოვიყენებთ.
              </p>
            </section>
            <section>
              <h2 className="text-xl font-black text-neutral-900">გარიგებები</h2>
              <p className="mt-2">
                მომხმარებლებს შორის ნივთის ყიდვა-გაყიდვა ხორციელდება უშუალოდ მყიდველსა და გამყიდველს შორის. SamoSell არ იღებს ნივთის საფასურს, არ ანაწილებს თანხას მხარეებს შორის და არ მოქმედებს როგორც escrow.
              </p>
            </section>
            <section>
              <h2 className="text-xl font-black text-neutral-900">ფასიანი ფუნქციები</h2>
              <p className="mt-2">
                SamoSell-ის ფასიანი ფუნქციებია VIP, TOP, VIP MAX და Home Banner. მათი ფასი, მომსახურების კოდი, მოქმედების ვადა, განთავსების ეფექტი, გადახდის მეთოდები და დაბრუნების პირობები მითითებულია გადახდის პირობებისა და თანხის დაბრუნების პოლიტიკის გვერდებზე.
              </p>
            </section>
          </div>
        </div>
      </section>
    </main>
  )
}

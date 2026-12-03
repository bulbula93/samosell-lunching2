import Link from "next/link"

/**
 * Visible language switch next to the logo. Server-safe (no client JS).
 * ka → links to the Russian page /ru; ru → back to the Georgian home page.
 */
export default function LanguageSwitch({ current }: { current: "ka" | "ru" }) {
  const target = current === "ka"
    ? { href: "/ru", lang: "ru", code: "RU", label: "Русская версия" }
    : { href: "/", lang: "ka", code: "ქარ", label: "ქართული ვერსია" }

  return (
    <Link
      href={target.href}
      hrefLang={target.lang}
      lang={target.lang}
      aria-label={target.label}
      title={target.label}
      data-language-switch={target.lang}
      className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-brand/30 bg-brand-soft px-2.5 text-xs font-black text-brand transition hover:border-brand hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:h-10 sm:px-3 sm:text-sm"
    >
      <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="hidden h-4 w-4 min-[380px]:block" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
      </svg>
      <span>{target.code}</span>
    </Link>
  )
}

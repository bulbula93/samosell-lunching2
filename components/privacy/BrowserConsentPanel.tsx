"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { SETTINGS_EVENT, saveBrowserConsent } from "@/lib/browser-preferences"
import { clearAllListingDrafts } from "@/lib/listing-draft"
import { useBrowserConsent } from "./useBrowserConsent"

const CONSENT_COPY = {
  ka: {
    settingsButton: "Cookies-ის პარამეტრები",
    title: "შენი არჩევანი, შენი კომფორტი",
    shortBody: "აუცილებელი cookies უსაფრთხოებისთვისაა. ფილტრების დამახსოვრება და ანალიტიკა მხოლოდ შენი თანხმობით ჩაირთვება.",
    body: "აუცილებელი cookies შესვლასა და უსაფრთხოებას ემსახურება. შენი თანხმობით დავიმახსოვრებთ ბოლოს ნანახ ნივთებს, ფილტრებსა და განცხადების მონახაზს ამ ბრაუზერში; ანალიტიკა საიტის გაუმჯობესებაში გვეხმარება. მარკეტინგის ცალკე თანხმობით Meta-ს რეკლამის შედეგებს გავზომავთ.",
    policyLink: "როგორ ვიყენებთ Cookies-სა და ბრაუზერში შენახვას",
    legend: "შენახვის პარამეტრები",
    necessary: "აუცილებელი — ყოველთვის ჩართული",
    personalization: "კომფორტი — ისტორია, ფილტრები, მონახაზი",
    analytics: "ანალიტიკა — ვიზიტები, ჩატვირთვის სიჩქარე და საიტზე ქცევა",
    marketing: "მარკეტინგი — Meta რეკლამის შედეგების გაზომვა",
    analyticsReloadNote: "ანალიტიკის გამორთვისას გვერდი განახლდება. თუ ფორმას ავსებ, ჯერ დაასრულე ან შეინახე მონახაზი.",
    save: "არჩევანის შენახვა",
    acceptAll: "ყველას მიღება",
    necessaryOnly: "მხოლოდ აუცილებელი",
    hideSettings: "პარამეტრების დამალვა",
    chooseSettings: "პარამეტრების არჩევა",
  },
  ru: {
    settingsButton: "Настройки cookies",
    title: "Ваш выбор, ваш комфорт",
    shortBody: "Обязательные cookies нужны для безопасности. Запоминание фильтров и аналитика включаются только с вашего согласия.",
    body: "Обязательные cookies нужны для входа и безопасности. С вашего согласия мы запомним в этом браузере недавно просмотренные вещи, фильтры и черновик объявления; аналитика помогает улучшать сайт. С отдельного согласия на маркетинг мы измеряем результаты рекламы Meta.",
    policyLink: "Как мы используем cookies и хранилище браузера",
    legend: "Настройки хранения",
    necessary: "Обязательные — всегда включены",
    personalization: "Комфорт — история, фильтры, черновик",
    analytics: "Аналитика — визиты, скорость загрузки и поведение на сайте",
    marketing: "Маркетинг — измерение результатов рекламы Meta",
    analyticsReloadNote: "При отключении аналитики страница перезагрузится. Если вы заполняете форму, сначала завершите её или сохраните черновик.",
    save: "Сохранить выбор",
    acceptAll: "Принять все",
    necessaryOnly: "Только обязательные",
    hideSettings: "Скрыть настройки",
    chooseSettings: "Выбрать настройки",
  },
} as const

/** Russian copy only on Russian-language pages; everything else stays Georgian. */
function useConsentCopy() {
  const pathname = usePathname()
  return CONSENT_COPY[pathname === "/ru" ? "ru" : "ka"]
}

export function BrowserSettingsButton() {
  const t = useConsentCopy()
  return <button type="button" onClick={() => window.dispatchEvent(new Event(SETTINGS_EVENT))}
    className="text-xs text-white/70 underline underline-offset-4 hover:text-white">{t.settingsButton}</button>
}

export default function BrowserConsentPanel() {
  const consent = useBrowserConsent()
  const t = useConsentCopy()
  const [ready, setReady] = useState(false)
  const [opened, setOpened] = useState(false)
  const [details, setDetails] = useState(false)
  const [personalization, setPersonalization] = useState(false)
  const [analytics, setAnalytics] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    queueMicrotask(() => setReady(true))
    function open() {
      previousFocus.current = document.activeElement as HTMLElement | null
      setOpened(true)
      setDetails(true)
      setPersonalization(consent?.personalization ?? false)
      setAnalytics(consent?.analytics ?? false); setMarketing(consent?.marketing ?? false)
      requestAnimationFrame(() => heading.current?.focus())
    }
    window.addEventListener(SETTINGS_EVENT, open)
    return () => window.removeEventListener(SETTINGS_EVENT, open)
  }, [consent])

  async function choose(personal: boolean, stats: boolean, ads = false) {
    saveBrowserConsent(personal, stats, ads)
    if (!personal) await clearAllListingDrafts().catch(() => undefined)
    setOpened(false)
    setDetails(false)
    previousFocus.current?.focus()
  }

  if (!ready || (consent && !opened)) return null

  return (
    <section role="dialog" aria-modal="false" aria-labelledby="browser-consent-title"
      className="fixed inset-x-3 bottom-[calc(var(--mobile-nav-offset)+env(safe-area-inset-bottom)+0.75rem)] z-[150] mx-auto max-h-[75dvh] max-w-md overflow-y-auto rounded-2xl border border-brand/20 bg-white p-3 text-text shadow-[0_12px_45px_rgba(7,63,59,0.2)] sm:inset-x-auto sm:bottom-5 sm:left-5 sm:p-5">
      <h2 id="browser-consent-title" ref={heading} tabIndex={-1} className="text-sm font-black">{t.title}</h2>
      <p className="mt-1.5 text-xs leading-5 text-text-soft">{details ? t.body : t.shortBody}</p>
      <Link href="/privacy-policy#browser-storage" className="mt-1.5 inline-block text-xs font-bold text-brand underline">{t.policyLink}</Link>
      {details ? <fieldset className="mt-3 space-y-3 rounded-xl bg-surface-alt p-3 text-sm">
        <legend className="sr-only">{t.legend}</legend>
        <label className="flex items-center gap-3"><input type="checkbox" checked disabled /> {t.necessary}</label>
        <label className="flex items-center gap-3"><input type="checkbox" checked={personalization} onChange={(e) => setPersonalization(e.target.checked)} /> {t.personalization}</label>
        <label className="flex items-center gap-3"><input type="checkbox" checked={analytics} onChange={(e) => { setAnalytics(e.target.checked); if (!e.target.checked) setMarketing(false) }} /> {t.analytics}</label>
        <label className="flex items-center gap-3"><input type="checkbox" checked={marketing} onChange={(e) => { setMarketing(e.target.checked); if (e.target.checked) setAnalytics(true) }} /> {t.marketing}</label>
        {consent?.analytics ? <p className="text-xs leading-5 text-text-soft">{t.analyticsReloadNote}</p> : null}
        <button type="button" onClick={() => void choose(personalization, analytics, marketing)} className="ui-btn-primary w-full">{t.save}</button>
      </fieldset> : null}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void choose(true, true, true)} className="ui-btn-secondary px-2 text-xs">{t.acceptAll}</button>
        <button type="button" onClick={() => void choose(false, false)} className="ui-btn-secondary px-2 text-xs">{t.necessaryOnly}</button>
      </div>
      <button type="button" aria-expanded={details} onClick={() => {
        if (!details) { setPersonalization(consent?.personalization ?? false); setAnalytics(consent?.analytics ?? false); setMarketing(consent?.marketing ?? false) }
        setDetails(!details)
      }} className="mt-2 w-full text-xs font-bold text-brand underline">{details ? t.hideSettings : t.chooseSettings}</button>
    </section>
  )
}

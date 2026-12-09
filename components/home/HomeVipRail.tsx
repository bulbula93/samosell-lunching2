"use client"

import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react"

const ARROW_CLASS =
  "absolute top-[38%] z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#073f3b]/10 bg-white/95 text-2xl text-[#073f3b] shadow-lg backdrop-blur transition duration-200 hover:scale-105 hover:bg-[#f6d98e] md:inline-flex"

/**
 * VIP rail: native swipe on phones (unchanged), arrows + hidden scrollbar on desktop.
 * Scroll state is read only on scroll/resize events — no timers, no server work.
 */
export default function HomeVipRail({ children, itemKeys }: { children: ReactNode; itemKeys: string[] }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(false)

  const update = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    setCanPrev(el.scrollLeft > 4)
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])

  useEffect(() => {
    update()
    const el = trackRef.current
    if (!el) return
    el.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", update)
    return () => {
      el.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [update])

  const scrollByPage = (direction: 1 | -1) => {
    const el = trackRef.current
    if (!el) return
    el.scrollBy({ left: direction * el.clientWidth * 0.9, behavior: "smooth" })
  }

  return (
    <div className="relative">
      <div
        ref={trackRef}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        data-home-vip-rail
      >
        {Children.toArray(children).map((card, index) => (
          <div
            key={itemKeys[index] ?? index}
            className="w-[76vw] max-w-[260px] shrink-0 snap-start sm:w-[240px] md:w-[calc((100%-2rem)/3)] md:max-w-none lg:w-[calc((100%-4rem)/5)]"
          >
            {card}
          </div>
        ))}
      </div>

      {canPrev ? (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-12 bg-gradient-to-r from-white to-transparent md:block" />
          <button type="button" onClick={() => scrollByPage(-1)} aria-label="წინა VIP განცხადებები" className={`${ARROW_CLASS} -left-5`}>
            <span aria-hidden="true">‹</span>
          </button>
        </>
      ) : null}
      {canNext ? (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden w-12 bg-gradient-to-l from-white to-transparent md:block" />
          <button type="button" onClick={() => scrollByPage(1)} aria-label="შემდეგი VIP განცხადებები" className={`${ARROW_CLASS} -right-5`}>
            <span aria-hidden="true">›</span>
          </button>
        </>
      ) : null}
    </div>
  )
}

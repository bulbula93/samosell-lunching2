"use client"

import Image from "next/image"
import { useCallback, useEffect, useRef, useState } from "react"

const MAX_SCALE = 5
const TAP_SCALE = 2.5

function distance(touches: TouchList) {
  return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
}

/**
 * Full-screen photo inside the site. Opening the file itself in a tab would show the storage server's address.
 * The photo has its own zoom: the browser's pinch would enlarge the whole page and leave it enlarged after closing.
 */
function PhotoViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const scaleRef = useRef(1)
  const [zoomed, setZoomed] = useState(false)

  /** Changes the size while the point under the fingers or pointer stays in place. */
  const zoomTo = useCallback((next: number, clientX: number, clientY: number) => {
    const scroller = scrollerRef.current
    const canvas = canvasRef.current
    if (!scroller || !canvas) return
    const scale = Math.min(MAX_SCALE, Math.max(1, next))
    const box = scroller.getBoundingClientRect()
    const x = clientX - box.left
    const y = clientY - box.top
    const ratio = scale / scaleRef.current
    const left = (scroller.scrollLeft + x) * ratio - x
    const top = (scroller.scrollTop + y) * ratio - y
    scaleRef.current = scale
    canvas.style.width = `${scale * 100}%`
    canvas.style.height = `${scale * 100}%`
    scroller.scrollLeft = left
    scroller.scrollTop = top
    setZoomed(scale > 1.01)
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    let startDistance = 0
    let startScale = 1
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return
      startDistance = distance(event.touches)
      startScale = scaleRef.current
    }
    const onMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || startDistance < 1) return
      event.preventDefault()
      zoomTo(
        startScale * distance(event.touches) / startDistance,
        (event.touches[0].clientX + event.touches[1].clientX) / 2,
        (event.touches[0].clientY + event.touches[1].clientY) / 2,
      )
    }
    // React attaches touchmove as passive, which cannot stop the page zoom.
    scroller.addEventListener("touchstart", onStart, { passive: true })
    scroller.addEventListener("touchmove", onMove, { passive: false })
    return () => {
      scroller.removeEventListener("touchstart", onStart)
      scroller.removeEventListener("touchmove", onMove)
    }
  }, [zoomTo])

  return (
    <dialog
      ref={dialogRef}
      aria-label={alt}
      onClose={onClose}
      className="fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-hidden border-0 bg-black p-0 backdrop:bg-black"
    >
      <div ref={scrollerRef} className="h-full w-full touch-pan-x touch-pan-y overflow-auto overscroll-contain [scrollbar-width:none]">
        <div
          ref={canvasRef}
          onDoubleClick={(event) => zoomTo(zoomed ? 1 : TAP_SCALE, event.clientX, event.clientY)}
          className={`h-full w-full ${zoomed ? "cursor-zoom-out" : "cursor-zoom-in"}`}
        >
          <Image src={src} alt={alt} width={2560} height={2560} unoptimized draggable={false} className="h-full w-full select-none object-contain" />
        </div>
      </div>
      <div className="absolute right-3 flex gap-2" style={{ top: "max(0.75rem, env(safe-area-inset-top))" }}>
        <button
          type="button"
          onClick={() => zoomTo(zoomed ? 1 : TAP_SCALE, window.innerWidth / 2, window.innerHeight / 2)}
          aria-label={zoomed ? "ფოტოს დაპატარავება" : "ფოტოს გადიდება"}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-2xl font-bold text-white ring-1 ring-white/40"
        >
          {zoomed ? "−" : "+"}
        </button>
        <button
          type="button"
          autoFocus
          onClick={() => dialogRef.current?.close()}
          aria-label="ფოტოს დახურვა"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-xl font-bold text-white ring-1 ring-white/40"
        >
          ✕
        </button>
      </div>
    </dialog>
  )
}

/** Photo in a chat bubble; a tap opens it full screen. */
export default function ChatPhoto({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="ფოტოს სრულ ზომაზე გახსნა" className="block cursor-zoom-in overflow-hidden rounded-xl bg-black/5">
        <Image src={src} alt={alt} width={720} height={720} unoptimized className="max-h-[420px] w-auto max-w-full object-contain" />
      </button>
      {open ? <PhotoViewer src={src} alt={alt} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

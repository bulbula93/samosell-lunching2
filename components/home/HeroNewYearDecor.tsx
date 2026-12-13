// Purely decorative New Year layer for the home hero banner.
// Server component: static SVG + CSS animations only, no client JS, no images.
// Everything is aria-hidden and pointer-events-none, so it never blocks the CTAs.
// Animations are disabled automatically by the global prefers-reduced-motion rule.

const WIRE_HEIGHT = 44
const SCALLOPS = 5
const SAG = 22
const WIRE_TOP = 6

function wireY(t: number) {
  // t in [0, 1] across the banner width; one sine "scallop" per segment
  const local = (t * SCALLOPS) % 1
  return WIRE_TOP + SAG * Math.sin(Math.PI * local)
}

const WIRE_POINTS = Array.from({ length: 201 }, (_, i) => {
  const t = i / 200
  return `${(t * 1000).toFixed(1)},${wireY(t).toFixed(2)}`
}).join(" ")

const BULB_COLORS = ["#d8a740", "#c2473d", "#2f8a6e", "#e9c46a", "#b83b5e"]

const BULBS = Array.from({ length: SCALLOPS * 4 }, (_, i) => {
  const t = (i + 0.5) / (SCALLOPS * 4)
  return {
    left: t * 100,
    top: wireY(t),
    color: BULB_COLORS[i % BULB_COLORS.length],
    delay: ((i * 37) % 23) / 10,
  }
})

// Snowflakes only over the right (photo) side so they never sit on top of text.
const FLAKES = Array.from({ length: 16 }, (_, i) => ({
  left: 46 + ((i * 29) % 52),
  size: 5 + ((i * 7) % 6),
  duration: 7 + ((i * 13) % 7),
  delay: -((i * 17) % 11),
  drift: (i % 2 === 0 ? 1 : -1) * (6 + (i % 4) * 3),
}))

const BAUBLES = [
  { right: "34%", string: 46, size: 30, color: "#075a53", delay: 0 },
  { right: "21%", string: 78, size: 24, color: "#c2473d", delay: -1.4 },
  { right: "7%", string: 34, size: 34, color: "#d8a740", delay: -0.7 },
]

function Bauble({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size * 1.18} viewBox="0 0 40 47" aria-hidden="true" focusable="false">
      <rect x="15" y="0" width="10" height="7" rx="1.5" fill="#c9a24a" />
      <circle cx="20" cy="27" r="19" fill={color} />
      <path d="M3.5 24 Q20 31 36.5 24" stroke="#f3e2b3" strokeOpacity="0.75" strokeWidth="2" fill="none" />
      <path d="M2.5 31 Q20 38 37.5 31" stroke="#f3e2b3" strokeOpacity="0.5" strokeWidth="1.4" fill="none" strokeDasharray="2 3" />
      <ellipse cx="13" cy="19" rx="4.5" ry="7" fill="#ffffff" fillOpacity="0.32" transform="rotate(28 13 19)" />
    </svg>
  )
}

export default function HeroNewYearDecor() {
  return (
    <div aria-hidden="true" data-testid="hero-new-year-decor" className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
      {/* Snowfall */}
      {FLAKES.map((flake, i) => (
        <span
          key={`flake-${i}`}
          className="samosell-snowflake absolute top-0 rounded-full"
          style={{
            left: `${flake.left}%`,
            width: flake.size,
            height: flake.size,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
            ["--snow-drift" as string]: `${flake.drift}px`,
          }}
        />
      ))}

      {/* Hanging baubles (tablet/desktop only — mobile is too tight) */}
      {BAUBLES.map((bauble, i) => (
        <div
          key={`bauble-${i}`}
          className="samosell-bauble absolute top-0 hidden flex-col items-center sm:flex"
          style={{ right: bauble.right, animationDelay: `${bauble.delay}s` }}
        >
          <span className="block w-px bg-[#b08d57]/70" style={{ height: bauble.string }} />
          <Bauble size={bauble.size} color={bauble.color} />
        </div>
      ))}

      {/* String lights */}
      <svg
        className="absolute inset-x-0 top-0 w-full"
        height={WIRE_HEIGHT}
        viewBox={`0 0 1000 ${WIRE_HEIGHT}`}
        preserveAspectRatio="none"
        focusable="false"
      >
        <polyline points={WIRE_POINTS} fill="none" stroke="#3d4a3f" strokeOpacity="0.55" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      {BULBS.map((bulb, i) => (
        <span
          key={`bulb-${i}`}
          className={`samosell-bulb absolute block h-[11px] w-[7px] -translate-x-1/2 rounded-b-full rounded-t-[3px] sm:h-[13px] sm:w-[8px] ${i % 2 === 1 ? "max-sm:hidden" : ""}`}
          style={{
            left: `${bulb.left}%`,
            top: bulb.top,
            backgroundColor: bulb.color,
            color: bulb.color,
            animationDelay: `${bulb.delay}s`,
          }}
        />
      ))}
    </div>
  )
}

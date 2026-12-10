/**
 * Decorative Santa hat drawn on top of the "S" of the header logo.
 * Positioned in % of the 900×275 logo box, so it scales with the logo on
 * mobile and desktop. Inline SVG: no extra network request.
 */
export default function SantaHat() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-testid="logo-santa-hat"
      viewBox="0 0 230 160"
      xmlns="http://www.w3.org/2000/svg"
      className="pointer-events-none absolute"
      style={{ left: "-0.44%", top: "-24%", width: "25.56%", height: "58.2%" }}
    >
      <path d="M28 112 C36 66 76 26 126 16 C164 9 194 28 200 66 C190 56 176 52 164 56 C170 74 172 92 170 106 Z" fill="#D7262B" />
      <path d="M126 16 C164 9 194 28 200 66 C190 56 176 52 164 56 C154 40 142 26 126 16 Z" fill="#A9161D" />
      <path d="M58 100 C70 68 94 44 122 32" stroke="#F25A5E" strokeWidth="7" strokeLinecap="round" fill="none" opacity=".5" />
      <g transform="rotate(-8 100 116)">
        <rect x="8" y="98" width="180" height="36" rx="18" fill="#FFFFFF" stroke="#EADFD0" strokeWidth="2.5" />
        <circle cx="34" cy="109" r="3.2" fill="#EFE7DB" />
        <circle cx="70" cy="121" r="3.2" fill="#EFE7DB" />
        <circle cx="110" cy="108" r="3.2" fill="#EFE7DB" />
        <circle cx="150" cy="120" r="3.2" fill="#EFE7DB" />
      </g>
      <circle cx="202" cy="76" r="18" fill="#FFFFFF" stroke="#EADFD0" strokeWidth="2.5" />
    </svg>
  )
}

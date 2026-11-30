import type { ReactNode } from 'react'

// Gedeelde hover-tooltip-stijlen voor grafieken: donker, solid vlak met lichte tekst.
// leesbaar boven lichte én donkere grafieken, in elk kleurschema.
export const tooltipBox = 'pointer-events-none rounded-lg border border-[#0e1a14] bg-[#16281f]/95 px-3 py-2.5 text-center shadow-lg'
export const tooltipValue = 'whitespace-nowrap text-[14px] font-semibold text-[#f0dfaf]'
export const tooltipSub = 'whitespace-nowrap text-[11px] text-[#c9d4bd]'

// Fixed-gepositioneerde tooltip op viewport-coördinaten: ontsnapt zo aan de
// overflow-clipping van grafiekcontainers (overflow-x-auto knipt verticaal mee) en staat
// met z-[60] altijd boven alle andere elementen. Dicht bij de bovenrand van het scherm
// klapt hij om naar onder de cursor, en horizontaal wordt hij binnen het scherm gehouden.
export function HoverTip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const vw = typeof window === 'undefined' ? 1200 : window.innerWidth
  const left = Math.max(110, Math.min(x, vw - 110))
  const flip = y < 120
  return <div className={`fixed z-[60] ${tooltipBox}`} style={{ left, top: y, transform: flip ? 'translate(-50%, 18px)' : 'translate(-50%, calc(-100% - 12px))' }}>{children}</div>
}

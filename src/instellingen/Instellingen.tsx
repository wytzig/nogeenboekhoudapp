import type { CSSProperties } from 'react'
import { KLEURSCHEMAS, useInstellingen, type Instellingen as InstellingenState, type Kleurschema } from './themas'

export { useInstellingen } from './themas'

function CheckIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l4 4L19 6" /></svg>
}

function DownloadIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5" /></svg>
}

// Preview-kaart: miniatuur van de app in de kleuren van het schema.
// Let op: inline styles hier gebruiken bewust géén `color`-property, zodat de
// dark-theme adapter in index.css (span[style*='color']) ze niet overschrijft.
function SchemeCard({ s, selected, onSelect }: { s: Kleurschema; selected: boolean; onSelect: () => void }) {
  const w = s.swatches
  const cardStyle: CSSProperties | undefined = selected
    ? { borderColor: w.accent, ['--tw-ring-color' as string]: w.accent }
    : undefined
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`group rounded-2xl border bg-white p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md ${selected ? 'ring-2' : 'border-[#e5e8e1]'}`}
      style={cardStyle}
    >
      <span className="block overflow-hidden rounded-xl border" style={{ borderColor: w.edge, background: `linear-gradient(135deg, ${w.bg} 0%, ${w.panel} 100%)` }}>
        <span className="flex h-24">
          <span className="w-9 shrink-0 border-r" style={{ background: w.surface, borderColor: w.edge }} />
          <span className="flex-1 p-2.5">
            <span className="block h-2 w-2/3 rounded-full" style={{ background: w.head }} />
            <span className="mt-2 block h-7 rounded-md border" style={{ background: w.panel, borderColor: w.edge }} />
            <span className="mt-2 flex gap-1.5">
              <span className="h-3.5 w-9 rounded-full" style={{ background: w.accent }} />
              <span className="h-3.5 w-6 rounded-full border" style={{ borderColor: w.edge }} />
            </span>
          </span>
        </span>
      </span>
      <span className="mt-3 flex items-start justify-between gap-2 px-1 pb-1">
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{s.name}</span>
          <span className="mt-0.5 block text-[12px] text-[#75816c]">{s.description}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="scheme-badge rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: w.chip, ['--badge-ink' as string]: w.accent }}>{s.mode === 'dark' ? 'Donker' : 'Licht'}</span>
          {selected && <span className="scheme-badge flex h-5 w-5 items-center justify-center rounded-full" style={{ background: w.accent, ['--badge-ink' as string]: w.bg }}><CheckIcon size={12} /></span>}
        </span>
      </span>
    </button>
  )
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-11 w-full items-center justify-between gap-4 text-left">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-[12px] text-[#75816c]">{hint}</span>}
      </span>
      <span className={`flex h-6 w-10 shrink-0 items-center rounded-full p-1 transition-colors ${checked ? 'bg-[#304e3e]' : 'bg-[#e8eee3]'}`}>
        <span className={`h-4 w-4 rounded-full bg-[#d0bc8c] transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  )
}

export function InstellingenPage({ ins, year, onExport }: { ins: InstellingenState; year: number; onExport: () => void }) {
  const panel = 'opus-panel rounded-2xl border border-[#e5e8e1] bg-white'
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <section className={`${panel} p-6 lg:col-span-2`} aria-label="Uiterlijk">
        <h2 className="font-serif text-2xl">Uiterlijk</h2>
        <p className="mb-6 mt-3 max-w-3xl text-sm leading-relaxed text-[#748069]">
          Kies een kleurschema voor de hele app — de pagina verandert direct mee. Je keuze wordt lokaal in je browser opgeslagen.
          Snel wisselen kan met de <kbd>t</kbd>-toets.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {KLEURSCHEMAS.map(s => <SchemeCard key={s.id} s={s} selected={ins.schema.id === s.id} onSelect={() => ins.setSchema(s.id)} />)}
        </div>
      </section>

      <section className={`${panel} p-6`} aria-label="Beweging">
        <h2 className="font-serif text-2xl">Beweging</h2>
        <p className="mb-4 mt-3 text-sm leading-relaxed text-[#748069]">
          Zachte overgangen bij het wisselen van kleurschema en bij hover-states. Staat je besturingssysteem op “minder beweging” (prefers-reduced-motion), dan zijn animaties sowieso uit.
        </p>
        <Toggle checked={ins.overgangen} onChange={ins.setOvergangen} label="Zachte kleurovergangen" hint="Uit = direct wisselen, zonder animatie." />
      </section>

      <section className={`${panel} p-6`} aria-label="Jouw spelregels">
        <h2 className="font-serif text-2xl">Jouw spelregels</h2>
        <p className="mb-6 mt-3 text-sm text-[#748069]">Uit je manifest — worden automatisch gecheckt zodra potjes geladen zijn.</p>
        {['Growth engine maximaal 5% van totaal vermogen', 'Herbalanceren per kwartaal', 'Winsten afromen naar de defensieve basis', 'Ethische screening bij nieuwe posities'].map(t => (
          <div key={t} className="flex min-h-16 items-center gap-3 border-t border-[#e6eade] text-sm">
            <span className="text-[#64844d]"><CheckIcon size={18} /></span>{t}
          </div>
        ))}
        <div className="mt-6 rounded-xl bg-[#f0f3e9] p-5">
          <h3 className="font-medium">Over deze app</h3>
          <p className="mt-2 text-sm leading-relaxed text-[#6c795f]">Transacties, maandtotalen en documenten zijn echt (uit de lokale datalaag in <code>public/data/</code>). Potjes, beleggingen en pensioenwaarden zijn n.t.b. — zie het functioneel design. Wijzigingen in de sessie worden niet opgeslagen.</p>
          <button onClick={onExport} className="mt-4 flex min-h-11 items-center gap-2 rounded-lg border border-[#cbd5bf] bg-white px-4 text-sm"><DownloadIcon size={17} />Exporteer data als JSON</button>
        </div>
        <p className="mt-5 text-[12px] text-[#75816c]">Instellingen (kleurenchema en beweging) worden wél lokaal bewaard — in <code>localStorage</code> van deze browser.</p>
      </section>
    </div>
  )
}

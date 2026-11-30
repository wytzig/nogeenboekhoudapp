import { useEffect, useRef, useState, type MouseEvent as UiMouseEvent } from 'react'
import { Icon } from './lib/icons'
import { HoverTip, tooltipSub, tooltipValue } from './lib/tooltip'
import BeleggingenPage from './pages/BeleggingenPage'
import CashEdelmetalenPage, { CASH_EDELMETALEN_LS_KEY } from './pages/CashEdelmetalenPage'
import { useInstellingen, InstellingenPage } from './instellingen/Instellingen'

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
const pctStr = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')}%`

type Transactie = { name: string; category: string; account: string; date: string; datum?: string; value: number; icon: string; internal?: boolean; naar_potje?: boolean }
type MaandTotaal = { maand: string; jaar: number; maand_nr: number; inkomsten: number; uitgaven: number; saldo: number; naar_potjes?: number; periode_start?: string; periode_eind?: string; inkomsten_per_categorie?: Record<string, number>; uitgaven_per_categorie?: Record<string, number> }
type DocumentItem = { name: string; source: string; type: string; path: string; size: number }

// Potjes-structuur is echt (uit je manifest); waardes zijn n.t.b. tot jaaroverzichten + koersen geladen zijn.
const pots = [
  { name: 'Defensieve basis', sub: 'Spaarrekening · ABN AMRO', target: 25, color: '#314f45', icon: 'shield' },
  { name: 'Indexfondsen', sub: 'ASN · DeGiro', target: 35, color: '#6f8a73', icon: 'chart' },
  { name: 'Pensioen', sub: 'ABP · ABN AMRO', target: 20, color: '#a1b29a', icon: 'sun' },
  { name: 'Liquiditeitsbuffer', sub: 'Betaal- en spaarrekeningen', target: 10, color: '#b9c5af', icon: 'wallet' },
  { name: 'Cash & edelmetalen', sub: 'Goud · Zilver · Contant', target: 6, color: '#d0bc8c', icon: 'diamond' },
  { name: 'Growth engine', sub: 'Aandelen · Bitcoin', target: 4, color: '#b18b69', icon: 'bolt' },
]
const nav = ['Dashboard', 'Potjes', 'Transacties', 'Beleggingen', 'Pensioen', 'Cash & edelmetalen', 'Belastingen', 'Documenten']
const navIcons = ['grid', 'wallet', 'arrows', 'chart', 'sun', 'diamond', 'file', 'folder']
const RANGES: Record<string, number> = { '1M': 1, '3M': 3, '6M': 6, '1J': 12, 'Alles': 999 }

// CBS inflatie (jaarmutatie CPI, tabel 70936NED) — live uit de browser, met strikte client-side limiet.
const CBS_TABLE = '86141NED' // "Consumentenprijzen; CPI 2025=100, index en mutaties" — opvolger van 70936NED
const CBS_MEASURE = 'M000238' // jaarmutatie CPI (% t.o.v. zelfde maand een jaar eerder)
const CBS_CATEGORIE = 'T001112' // 000000 Alle bestedingen
const CBS_MIN_INTERVAL_MS = 60_000 // fair use: max 1 request per minuut
const CBS_CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 24 uur browser-cache
// CBS migreerde de OData API naar datasets.cbs.nl (oude opendata.cbs.nl geeft 404). Tabel 86141NED heeft alleen Observations, geen TypedDataSet.
const CBS_PATHS = [
  `https://datasets.cbs.nl/odata/v1/CBS/${CBS_TABLE}/Observations`,
  `https://opendata.cbs.nl/ODataApi/${CBS_TABLE}/TypedDataSet`,
]
const CBS_QUERY = `?$filter=Measure%20eq%20%27${CBS_MEASURE}%27%20and%20Bestedingscategorieen%20eq%20%27${CBS_CATEGORIE}%27%20and%20Perioden%20ge%20%272024MM01%27&$orderby=Perioden%20desc&$top=2000`

type CbsState = { data: Record<string, number>; status: 'idle' | 'loading' | 'ok' | 'error'; error: string | null; lastFetch: number | null; source: 'cache' | 'live' | null }

function useCbsInflatie(): CbsState & { reload: () => void } {
  const [state, setState] = useState<CbsState>({ data: {}, status: 'idle', error: null, lastFetch: null, source: null })
  const lastFetchRef = useRef(0)
  const inFlightRef = useRef(false)
  const fetchCbs = async (manual = false) => {
    if (inFlightRef.current) return // er loopt al een request (o.a. dubbele mount in dev) — stilzwijgend overslaan
    const now = Date.now()
    if (lastFetchRef.current && now - lastFetchRef.current < CBS_MIN_INTERVAL_MS) {
      if (manual) {
        const wait = Math.ceil((CBS_MIN_INTERVAL_MS - (now - lastFetchRef.current)) / 1000)
        setState(s => ({ ...s, status: 'error', error: `Te veel requests: maximaal 1× per 60 seconden (fair use). Volgende poging over ${wait} s — de laatst geladen CBS-data blijft gewoon zichtbaar.` }))
      }
      return
    }
    inFlightRef.current = true
    lastFetchRef.current = now
    setState(s => ({ ...s, status: 'loading', error: null }))
    try {
      let json: any = null
      const errs: string[] = []
      for (const base of CBS_PATHS) {
        try {
          const res = await fetch(base + CBS_QUERY)
          if (res.status === 429) throw new Error('CBS API gaf HTTP 429 (Too Many Requests): te veel API-requests. Wacht minstens 1 minuut en probeer opnieuw.')
          if (res.status === 500) throw new Error('CBS API gaf HTTP 500 (CBS weigert queries met >10.000 records). Probeer het over 1 minuut opnieuw.')
          if (res.status === 404) { errs.push(`404 op ${base}`); continue }
          if (!res.ok) { errs.push(`HTTP ${res.status} op ${base}`); continue }
          json = await res.json()
          break
        } catch (e) {
          if (String((e as Error).message).startsWith('CBS API gaf')) throw e
          errs.push(`${String((e as Error).message || e)} (${base})`)
        }
      }
      if (!json) throw new Error(`CBS API gaf geen geldige response: ${errs.join('; ')}. Probeer het over 1 minuut opnieuw.`)
      const rows: Record<string, unknown>[] = Array.isArray(json) ? json : (json.value || [])
      const data: Record<string, number> = {}
      const normPeriode = (p: string) => { const m = /^(\d{4})MM(\d{2})$/.exec(p); return m ? `${m[1]}M${m[2]}` : (/^\d{4}M\d{2}$/.test(p) ? p : null) } // nieuwe portal: 2026MM10 → 2026M10
      for (const r of rows) {
        const p = normPeriode(String(r.Perioden || ''))
        if (!p) continue
        if (r.Measure !== undefined && String(r.Measure) !== CBS_MEASURE) continue // alleen jaarmutatie CPI (M000238)
        const key = Object.keys(r).find(k => k !== 'Perioden' && k !== 'Id' && k !== 'ID' && typeof r[k] === 'number' && /jaarmutatie/i.test(k))
          || (typeof r.Value === 'number' ? 'Value' : undefined)
          || Object.keys(r).find(k => k !== 'Perioden' && k !== 'Id' && k !== 'ID' && typeof r[k] === 'number')
        if (key) data[p] = Number(r[key])
      }
      if (!Object.keys(data).length) throw new Error('CBS retourneerde geen bruikbare jaarmutaties (lege set).')
      try { localStorage.setItem(`cbs-inflatie-${CBS_TABLE}`, JSON.stringify({ ts: now, data })) } catch { /* private mode */ }
      setState({ data, status: 'ok', error: null, lastFetch: now, source: 'live' })
    } catch (e) {
      setState(s => ({ ...s, status: 'error', error: String((e as Error)?.message || e) }))
    } finally {
      inFlightRef.current = false
    }
  }
  useEffect(() => {
    let c: { ts: number; data: Record<string, number> } | null = null
    try { c = JSON.parse(localStorage.getItem(`cbs-inflatie-${CBS_TABLE}`) || 'null') } catch { /* onleesbaar */ }
    if (c && c.data && Date.now() - c.ts < CBS_CACHE_TTL_MS) {
      lastFetchRef.current = c.ts
      setState({ data: c.data, status: 'ok', error: null, lastFetch: c.ts, source: 'cache' })
    } else {
      void fetchCbs(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return { ...state, reload: () => { void fetchCbs(true) } }
}

function periodeGrenzen(jaar: number, maand: number) {
  // kalendermaand: 1e t/m laatste dag van de maand
  const dagen = new Date(jaar, maand, 0).getDate()
  const f = (d: number) => new Date(jaar, maand - 1, d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })
  return `${f(1)} t/m ${f(dagen)}`
}

const MAAND_KORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
function maandLabel(m: { jaar: number; maand_nr: number }, i: number, n: number) {
  const kort = MAAND_KORT[m.maand_nr - 1] || String(m.maand_nr)
  return m.maand_nr === 1 || i === 0 || i === n - 1 ? `${kort} ’${String(m.jaar).slice(2)}` : kort
}
const labelStap = (n: number) => Math.max(1, Math.ceil(n / 16))
// y-as schaalt mee met de data: top = 115% van de maximale maandwaarde, afgerond naar een "mooi" getal
// (max €150 → as tot €200; max €1.200 → as tot €1.500; max €16.108 → as tot €20.000).
const niceTop = (vmax: number) => { const raw = Math.max(vmax, 1) * 1.15; const base = Math.pow(10, Math.floor(Math.log10(raw))); const s = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(x => x * base >= raw) ?? 10; return s * base }
const kEur = (v: number) => v >= 1000 ? `€ ${(v / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}k` : `€ ${Math.round(v)}`

function spark(vals: number[]) {
  const w = 85, h = 34
  if (vals.length === 0) return ''
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1
  return vals.map((v, i) => `${((i / (vals.length - 1 || 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`).join(' ')
}

type Kpi = { key: string; label: string; value: string; change: string; note: string; icon: string; line: string; expand?: boolean }

function App() {
  const ins = useInstellingen()
  const [page, setPage] = useState('Dashboard')
  const [range, setRange] = useState('1J')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const [transactions, setTransactions] = useState<Transactie[]>([])
  const [maandtotalen, setMaandtotalen] = useState<MaandTotaal[]>([])
  const [documenten, setDocumenten] = useState<DocumentItem[]>([])
  const [mobile, setMobile] = useState(false)
  const [selectedPot, setSelectedPot] = useState<string | null>(null)
  const [checked, setChecked] = useState([true, true, false, false])
  const [expanded, setExpanded] = useState<null | 'inkomen' | 'uitgaven'>(null)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [mPos, setMPos] = useState<{ x: number; y: number } | null>(null)
  const cbs = useCbsInflatie()
  const now = new Date()
  const year = now.getFullYear()
  useEffect(() => {
    fetch('/data/transacties.json').then(r => r.json()).then(d => setTransactions(d.transacties || [])).catch(() => setTransactions([]))
    fetch('/data/maandtotalen.json').then(r => r.json()).then(d => setMaandtotalen(d.maanden || [])).catch(() => setMaandtotalen([]))
    fetch('/data/documenten.json').then(r => r.json()).then(d => setDocumenten(d.documenten || [])).catch(() => setDocumenten([]))
  }, [])
  const laatsteMaand = maandtotalen.length > 0 ? maandtotalen[maandtotalen.length - 1] : null
  const vorigeMaand = maandtotalen.length > 1 ? maandtotalen[maandtotalen.length - 2] : null
  const pct = (nu: number, was: number | null) => was && was !== 0 ? pctStr((nu - was) / Math.abs(was) * 100) : '—'
  const slice = maandtotalen.slice(-RANGES[range])
  const saldi = slice.map(m => m.saldo)
  const toggleExpand = (k: 'inkomen' | 'uitgaven') => setExpanded(expanded === k ? null : k)
  function navigate(p: string) { setPage(p); setSearch(''); setMobile(false); setSelectedPot(null); setExpanded(null) }
  function exportData() {
    let cashEdelmetalen = null
    try { cashEdelmetalen = JSON.parse(localStorage.getItem(CASH_EDELMETALEN_LS_KEY) || 'null') } catch { /* onleesbaar */ }
    const blob = new Blob([JSON.stringify({ transacties: transactions, maandtotalen, documenten, cash_edelmetalen: cashEdelmetalen }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'wytzig-boekhouding-data.json'; a.click(); URL.revokeObjectURL(url)
  }
  // grafiek: echt bank saldo per maand (uit maandtotalen.json)
  const L = 52, R = 635, T = 18, B = 184
  const smin = saldi.length ? Math.min(...saldi) : 0
  const smax = saldi.length ? Math.max(...saldi) : 1
  const sspan = smax - smin || 1
  const X = (i: number) => L + (i / (saldi.length - 1 || 1)) * (R - L)
  const Y = (v: number) => B - ((v - smin) / sspan) * (B - T)
  const linePath = saldi.length ? saldi.map((v, i) => `${i === 0 ? 'M' : 'L'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ') : ''
  const areaPath = linePath ? `${linePath} L${R} ${B} L${L} ${B} Z` : ''
  const onSaldoMove = (e: UiMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 650
    const n = saldi.length
    setMPos({ x: e.clientX, y: e.clientY })
    if (n < 2) { setHoverIdx(null); return }
    setHoverIdx(Math.max(0, Math.min(n - 1, Math.round(((x - L) / (R - L)) * (n - 1)))))
  }
  const panel = 'opus-panel rounded-2xl border border-[#e5e8e1] bg-white'
  const ntbBox = 'rounded-xl border border-dashed border-[#c9d4bd] bg-[#f6f8f1] p-5 text-sm leading-relaxed text-[#66745b]'
  const kpis: Kpi[] = [
    { key: 'saldo', label: 'Bank saldo (ASN)', value: euro(laatsteMaand?.saldo ?? 0), change: pct(laatsteMaand?.saldo ?? 0, vorigeMaand?.saldo ?? null), note: laatsteMaand ? `maand ${laatsteMaand.maand}` : '', icon: 'wallet', line: spark(saldi) },
    { key: 'inkomen', label: 'Inkomen deze maand', value: euro(laatsteMaand?.inkomsten ?? 0), change: pct(laatsteMaand?.inkomsten ?? 0, vorigeMaand?.inkomsten ?? null), note: laatsteMaand ? `maand ${laatsteMaand.maand} · klik voor meer` : 'klik voor meer', icon: 'arrows', line: spark(slice.map(m => m.inkomsten)), expand: true },
    { key: 'uitgaven', label: 'Uitgaven deze maand', value: euro(laatsteMaand?.uitgaven ?? 0), change: pct(laatsteMaand?.uitgaven ?? 0, vorigeMaand?.uitgaven ?? null), note: laatsteMaand ? `maand ${laatsteMaand.maand} · klik voor meer` : 'klik voor meer', icon: 'bag', line: spark(slice.map(m => m.uitgaven)), expand: true },
    { key: 'delta', label: 'Delta (inkomen − uitgaven)', value: 'n.t.b.', change: '', note: 'wordt nog gebouwd — geen fictieve data', icon: 'arrows', line: '' },
  ]
  return <div data-theme={ins.dark ? 'dark' : 'light'} data-scheme={ins.schema.id} className={`opus-app min-h-screen bg-[#f6f7f3] text-[#23352e] lg:pl-[240px] ${ins.overgangen ? '' : 'zonder-overgangen'}`}>
    {mobile && <button className="fixed inset-0 z-30 bg-black/30 lg:hidden" aria-label="Menu sluiten" onClick={() => setMobile(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-[240px] flex-col border-r border-[#e3e7de] bg-[#fbfcf8] px-5 py-8 ${mobile ? '' : 'hidden lg:flex'}`}>
      <a href="#" onClick={e => { e.preventDefault(); navigate('Dashboard') }} className="mb-10 flex items-center gap-3 px-2"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2f4d40] font-serif text-2xl text-white">w<span className="text-[#d5c496]">.</span></span><span className="min-w-0"><strong className="block font-serif text-lg font-medium leading-tight tracking-tight">wytzig's boekhouding</strong><span className="mt-0.5 block text-[10px] font-semibold tracking-[2.7px] text-[#657366]">FINANCIEEL OVERZICHT</span></span></a>
      <p className="mb-3 px-3 text-[12px] font-semibold tracking-widest text-[#748071]">WERKRUIMTE</p>
      <nav className="space-y-1">{nav.map((n, i) => <button key={n} onClick={() => navigate(n)} aria-current={page === n ? 'page' : undefined} className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] ${page === n ? 'bg-[#e8eee3] font-semibold text-[#2d503b]' : 'text-[#667064] hover:bg-[#f0f2ec]'}`}><Icon name={navIcons[i]} />{n}{n === 'Documenten' && <span className="ml-auto rounded bg-[#ebeee6] px-1.5 text-[12px]">{documenten.length}</span>}</button>)}</nav>
      <div className="mt-auto pt-12"><div className="rounded-xl border border-[#e2e7d9] bg-[#f0f4e9] p-4"><div className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className="h-2 w-2 rounded-full bg-[#658252]" />Jouw data, jouw regie</div><p className="text-[14px] leading-relaxed text-[#65715e]">Local-first. Transacties en documenten komen uit de lokale datalaag (public/data).</p></div>
      <button onClick={() => navigate('Instellingen')} className="theme-toggle mt-5 flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border px-3 text-sm" title="Kleurschema kiezen in Instellingen — sneltoets: T"><span className="flex min-w-0 items-center gap-3"><Icon name="sun" /><span className="truncate">Kleurschema · {ins.schema.name}</span></span><span className="h-4 w-4 shrink-0 rounded-full border border-black/10" style={{ background: ins.schema.swatches.accent }} /></button>
      <button onClick={() => navigate('Instellingen')} className="mt-2 flex min-h-11 items-center gap-3 px-3 text-sm text-[#657064]"><Icon name="settings" />Instellingen</button>
      <div className="mt-4 flex items-center gap-3 border-t border-[#e3e7de] px-2 pt-5"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e9e2d4] text-sm font-semibold">LW</span><div className="text-sm font-medium">Jouw administratie<p className="text-[12px] font-normal text-[#6b7468]">Persoonlijke werkruimte</p></div></div></div>
    </aside>
    <header className="flex h-[82px] items-center justify-between gap-4 border-b border-[#e5e8e0] bg-[#fcfdf9] px-5 md:px-10"><div className="flex items-center gap-3"><button onClick={() => setMobile(true)} aria-label="Menu openen" className="h-11 w-11 lg:hidden">☰</button><span className="text-sm text-[#768071]">Werkruimte <span className="mx-3 text-[#a4ab9f]">/</span><span className="font-medium text-[#354737]">{page}</span></span></div><div className="flex items-center gap-4"><span className="hidden items-center gap-2 rounded-full border border-[#e1e6da] px-3 py-1.5 text-[12px] text-[#59704d] sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-[#7d9566]" />Lokaal · data uit datalaag</span><button onClick={() => setNotice('Je bent helemaal bij. Er zijn geen nieuwe meldingen.')} aria-label="Meldingen" className="flex h-11 w-11 items-center justify-center text-[#687461]"><Icon name="bell" /></button></div></header>
    <main className="mx-auto max-w-[1510px] px-5 py-8 md:px-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-5"><div><div className="mb-2 flex items-center gap-2 text-sm text-[#74806e]"><span className="h-1 w-1 rounded-full bg-[#788d65]" />{now.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div><h1 className="font-serif text-[36px] leading-tight tracking-[-1px]">{page === 'Dashboard' ? 'Alles in balans.' : page}</h1><p className="mt-2 text-sm text-[#707b6c]">{page === 'Dashboard' ? 'Transacties en saldi zijn echt; potjes en posities volgen nog.' : 'Overzicht, inzicht en controle over jouw financiële toekomst.'}</p></div></div>
      {notice && <div role="status" className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-[#cedcc3] bg-[#edf3e6] px-4 text-sm">{notice}<button aria-label="Melding sluiten" onClick={() => setNotice('')} className="flex h-11 w-11 shrink-0 items-center justify-center"><Icon name="close" size={17} /></button></div>}
      {page === 'Dashboard' ? <>
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{kpis.map(k => <section key={k.key} role={k.expand ? 'button' : undefined} tabIndex={k.expand ? 0 : undefined} aria-expanded={k.expand ? expanded === k.key : undefined} title={k.expand ? 'Klik om de grote weergave te openen' : undefined} onClick={k.expand ? () => toggleExpand(k.key as 'inkomen' | 'uitgaven') : undefined} onKeyDown={k.expand ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleExpand(k.key as 'inkomen' | 'uitgaven') } } : undefined} className={`${panel} p-5 ${k.expand ? 'cursor-pointer transition hover:border-[#9fb489] hover:shadow-sm' : ''}`}>
          <div className="flex items-center justify-between text-sm text-[#6e7967]">{k.label}<span className="flex items-center gap-1.5"><Icon name={k.icon} size={18} />{k.expand && <Icon name={expanded === k.key ? 'up' : 'down'} size={15} />}</span></div>
          <div className="mt-4 flex items-end justify-between gap-2"><strong className="text-[29px] font-medium tracking-[-1px]">{k.value}</strong>{k.line && <svg className="mb-1 shrink-0 text-[#82986a]" width="76" height="33" viewBox="0 0 85 34"><polyline points={k.line} fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>}</div>
          <div className="mt-3 text-[12px]"><span className="mr-2 rounded bg-[#edf3e7] px-1.5 py-1 font-medium text-[#526d3d]">↗ {k.change}</span><span className="text-[#73806b]">{k.note}</span></div>
        </section>)}</div>
        {expanded === 'inkomen' && <InkomenView maanden={maandtotalen} transacties={transactions} cbs={cbs} onClose={() => setExpanded(null)} />}
        {expanded === 'uitgaven' && <UitgavenView maanden={maandtotalen} transacties={transactions} onClose={() => setExpanded(null)} />}
        <div className="mb-6 grid gap-6 xl:grid-cols-[1.65fr_1fr]">
          <section className={`${panel} overflow-hidden p-6`}><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">Bank saldo per maand</h2><p className="mt-1 text-sm text-[#73806c]">Echte saldi uit je ASN-transacties, per kalendermaand (1e t/m einde van de maand). Beweeg over een punt voor het exacte bedrag en de exacte periode.</p></div><div className="flex rounded-lg bg-[#f2f4ed] p-1">{Object.keys(RANGES).map(r => <button key={r} onClick={() => { setRange(r); setHoverIdx(null) }} aria-pressed={range === r} className={`min-h-9 min-w-10 rounded-md px-2 text-[12px] ${range === r ? 'bg-white font-semibold shadow-sm' : 'text-[#75816e]'}`}>{r}</button>)}</div></div>
            <div className="mt-5 flex items-center gap-3"><span className="text-2xl font-medium tracking-tight">{euro(laatsteMaand?.saldo ?? 0)}</span><span className="rounded-md bg-[#edf3e7] px-2 py-1 text-[12px] font-medium text-[#54743d]">{laatsteMaand?.maand}</span></div>
            <div className="relative">
            <svg role="img" aria-label={`Bank saldo per maand, actueel ${euro(laatsteMaand?.saldo ?? 0)}`} viewBox="0 0 650 226" className="mt-3 w-full overflow-visible" onMouseMove={onSaldoMove} onMouseLeave={() => { setHoverIdx(null); setMPos(null) }}><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b6c49c" stopOpacity=".55" /><stop offset="1" stopColor="#e6eddc" stopOpacity=".15" /></linearGradient></defs>{[0, 1, 2, 3].map(i => { const v = smin + (sspan * i) / 3; const y = Y(v); return <g key={i}><line x1={L} x2={R} y1={y} y2={y} stroke="#edf0e7" strokeDasharray="3 4" /><text x="0" y={y + 4} fontSize="12.5" fill="#6b7562">€{Math.round(v / 1000)}k</text></g> })}{saldi.length > 0 && <path d={areaPath} fill="url(#area)" />}{saldi.length > 0 && <path d={linePath} fill="none" stroke="#72885b" strokeWidth="2.7" />}{hoverIdx !== null && <line x1={X(hoverIdx)} x2={X(hoverIdx)} y1={T} y2={B} stroke="#9fb08a" strokeDasharray="3 3" />}{slice.map((m, i) => <circle key={m.maand} cx={X(i)} cy={Y(saldi[i])} r={hoverIdx === i ? 6 : 3.2} fill={hoverIdx === i ? '#2f4d40' : '#72885b'} stroke="white" strokeWidth="1.5"><title>{`${m.maand}: ${euro(saldi[i])} (${periodeGrenzen(m.jaar, m.maand_nr)})`}</title></circle>)}{slice.map((m, i) => i % Math.max(1, Math.ceil(saldi.length / 10)) === 0 || i === saldi.length - 1 ? <text key={m.maand} x={X(i)} y="214" fontSize="12.5" fill="#6b7562" textAnchor="middle">{m.maand}</text> : null)}</svg>
            {hoverIdx !== null && mPos && slice[hoverIdx] && <HoverTip x={mPos.x} y={mPos.y}><div className={tooltipValue}>{euro(saldi[hoverIdx])}</div><div className={tooltipSub}>maand {slice[hoverIdx].maand} · {periodeGrenzen(slice[hoverIdx].jaar, slice[hoverIdx].maand_nr)}</div></HoverTip>}
            </div>
            <div className="mt-1 flex items-center justify-center gap-2 text-[12px] text-[#73806a]"><span className="h-2 w-2 rounded-full bg-[#7c9062]" />Bank saldo (ASN) · totaal vermogen volgt zodra potjes geladen zijn</div>
          </section>
          <section className={`${panel} p-6`}><div className="flex items-center justify-between"><h2 className="font-semibold">Jouw vermogensverdeling</h2><button className="flex h-9 w-9 items-center justify-center" aria-label="Alle potjes bekijken" onClick={() => navigate('Potjes')}><Icon name="arrow" size={18} /></button></div>
            <div className={`${ntbBox} my-5`}><strong className="text-[#3c5240]">Nog te implementeren.</strong> Potjes-waardes laden we uit jaaroverzichten (T212, ASN, ABN, ABP) + marktdata (BTC, edelmetalen, koersen). Tot die koppeling tonen we hier geen fictieve bedragen.</div>
            <div className="space-y-2.5">{pots.map(p => <div key={p.name} className="flex items-center gap-2 text-[12px]"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} /><span className="flex-1 text-[#687460]">{p.name}</span><span className="font-medium text-[#8a947f]">n.t.b.</span><span className="w-12 text-right text-[#76816e]">doel {p.target}%</span></div>)}</div></section>
        </div>
        <div className="mb-6 grid gap-6 xl:grid-cols-[1.65fr_1fr]"><section className={`${panel} p-6`}><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Jouw potjes</h2><button onClick={() => navigate('Potjes')} className="flex min-h-11 items-center gap-2 text-sm text-[#657852]">Alle potjes <Icon name="arrow" size={16} /></button></div><div className="grid gap-x-7 gap-y-4 sm:grid-cols-2">{pots.slice(0, 4).map(p => <button key={p.name} onClick={() => { navigate('Potjes'); setSelectedPot(p.name) }} className="text-left"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eff2e9]" style={{ color: p.color }}><Icon name={p.icon} /></span><div className="flex-1"><p className="text-sm font-medium">{p.name}</p><p className="mt-0.5 text-[12px] text-[#7a8471]">doel {p.target}% · waarde n.t.b.</p></div></div></button>)}</div></section>
        <section className="rounded-2xl border border-[#dfe5d3] bg-[#edf1e4] p-6"><div className="mb-4 flex items-center gap-2 font-semibold"><Icon name="shield" size={19} />Op koers</div><p className="font-serif text-2xl leading-snug">Rust in je hoofd.<br />Grip op je toekomst.</p><p className="mt-3 text-sm leading-relaxed text-[#66745b]">Je spelregels (growth engine ≤ 5%, kwartaal-herbalancering) checken we automatisch zodra de potjes geladen zijn.</p><button onClick={() => navigate('Instellingen')} className="mt-4 flex min-h-11 items-center gap-2 text-sm font-medium text-[#4d643d]">Bekijk je spelregels <Icon name="arrow" size={16} /></button></section></div>
        <section className={`${panel} p-6`}><div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Recente transacties</h2><button onClick={() => navigate('Transacties')} className="min-h-11 text-sm text-[#637852]">Alle transacties →</button></div><TransactionList items={transactions.slice(0, 5)} /></section>
      </> : page === 'Cash & edelmetalen' ? <CashEdelmetalenPage /> :
      page === 'Potjes' ? <>
      <div className={`${ntbBox} mb-6`}><strong className="text-[#3c5240]">Waardes n.t.b.</strong> — potjes laden we uit jaaroverzichten (T212, ASN, ABN, ABP) + marktdata. Uitzondering: Cash &amp; edelmetalen heeft een eigen pagina met live metaalprijzen.</div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{pots.map(p => <button key={p.name} onClick={() => p.name === 'Cash & edelmetalen' ? navigate('Cash & edelmetalen') : setSelectedPot(p.name)} className={`${panel} p-6 text-left hover:border-[#8b9c7a] ${selectedPot === p.name ? 'ring-2 ring-[#7f9569]' : ''}`}><span className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#eef2e7]" style={{ color: p.color }}><Icon name={p.icon} size={25} /></span><h2 className="font-semibold">{p.name}</h2><p className="mt-1 text-sm text-[#74806a]">{p.sub}</p><p className="my-5 text-3xl font-medium text-[#8a947f]">n.t.b.</p><div className="flex justify-between text-sm text-[#6d7b62]"><span>doel {p.target}%</span><span>waarde volgt</span></div><div className="mt-3 h-2 rounded bg-[#eef1e7]"><div className="h-2 rounded bg-[#c9d4bd]" style={{ width: `${p.target * 2}%` }} /></div></button>)}</div>{selectedPot && <section className={`${panel} mt-6 p-6`}><h2 className="mb-3 font-serif text-2xl">{selectedPot}</h2><p className="text-sm leading-relaxed text-[#6b785e]">Waarde n.t.b. — allocatie checken we automatisch zodra potjes geladen zijn. Onderstaande transacties zijn echt (ASN).</p><h3 className="mb-3 mt-6 font-medium">Recente bewegingen (ASN)</h3><TransactionList items={transactions.filter(t => t.account === 'ASN Bank').slice(0, 10)} /></section>}</> :
      page === 'Transacties' ? <section className={`${panel} p-6`}><Search value={search} setValue={setSearch} placeholder="Zoek op omschrijving, categorie of rekening…" /><TransactionList items={transactions.filter(t => `${t.name} ${t.category} ${t.account}`.toLowerCase().includes(search.toLowerCase()))} /></section> :
      page === 'Beleggingen' ? <BeleggingenPage /> :
      page === 'Pensioen' ? <><div className={`${ntbBox} mb-6`}><strong className="text-[#3c5240]">Waardes n.t.b.</strong> — UPO, factor A en jaarruimte laden we uit <code>01-bronnen/pensioen/</code> (nog te koppelen).</div><div className="grid gap-5 md:grid-cols-2">{[{ name: 'ABP pensioen' }, { name: 'ABN AMRO aanvullend' }].map(p => <section className={`${panel} p-6`} key={p.name}><Icon name="sun" /><h2 className="mt-4 font-semibold">{p.name}</h2><p className="my-4 text-3xl font-medium text-[#8a947f]">n.t.b.</p><p className="text-sm text-[#728067]">Volgt uit UPO + jaarruimte-berekening.</p></section>)}</div><section className={`${panel} mt-6 p-6`}><h2 className="font-semibold">Jaarruimte & documenten</h2><p className="my-3 text-sm leading-relaxed text-[#6f7b64]">Voor een betrouwbare jaarruimte-berekening zijn inkomen, factor A en de fiscale regels van het betreffende jaar nodig — als aparte module nog te bouwen.</p><button onClick={() => navigate('Documenten')} className="min-h-11 text-sm font-semibold">Bekijk bronbestanden →</button></section></> :
      page === 'Belastingen' ? <section className={`${panel} max-w-3xl p-6`}><div className="flex items-center justify-between gap-4"><h2 className="font-serif text-2xl">Voorbereiding aangifte {year - 1}</h2><span className="rounded-full bg-[#f1ead9] px-3 py-2 text-[12px] text-[#7c6032]">{checked.filter(Boolean).length} / 4 compleet</span></div><p className="mb-6 mt-3 text-sm text-[#748069]">Jouw checklist voor een goed voorbereid aangifteseizoen.</p>{['Jaaroverzichten bankrekeningen', 'Jaaroverzichten beleggingen', 'UPO & factor A controleren', 'Vermogen op peildatum verifiëren'].map((t, i) => <label key={t} className="flex min-h-16 cursor-pointer items-center gap-4 border-t border-[#e8ebdf] text-sm"><input type="checkbox" className="h-5 w-5 accent-[#49663d]" checked={checked[i]} onChange={() => setChecked(checked.map((v, j) => j === i ? !v : v))} />{t}</label>)}<p className="mt-5 rounded-lg bg-[#f3f5ed] p-4 text-sm text-[#707b65]">Bronbestanden verzamel je in <code>01-bronnen/belasting</code> — zie plan-2026-2027.</p></section> :
      page === 'Documenten' ? <section className={`${panel} p-6`}><Search value={search} setValue={setSearch} placeholder="Zoek in bronbestanden…" />{documenten.length === 0 && <p className="py-8 text-sm text-[#6d7961]">Nog geen bronbestanden gevonden — run <code>tools/exporteer_data_naar_app.py</code>.</p>}{documenten.filter(d => `${d.name} ${d.source} ${d.type}`.toLowerCase().includes(search.toLowerCase())).map(d => <div key={d.path} className="flex flex-wrap items-center gap-4 border-b border-[#edf0e7] py-5"><span className="rounded-lg bg-[#eff2e9] p-3"><Icon name="file" /></span><div className="flex-1"><h3 className="text-sm font-medium">{d.name}</h3><p className="mt-1 text-sm text-[#77836c]">{d.path} · {(d.size / 1024).toFixed(0)} kB</p></div><span className="text-[12px] text-[#75816c]">01-bronnen</span></div>)}</section> :
      page === 'Instellingen' ? <InstellingenPage ins={ins} year={year} onExport={exportData} /> :
      <section className={`${panel} max-w-3xl p-6`}><h2 className="font-serif text-2xl">Jouw spelregels</h2><p className="mb-6 mt-3 text-sm text-[#748069]">Uit je manifest — worden automatisch gecheckt zodra potjes geladen zijn.</p>{['Growth engine maximaal 5% van totaal vermogen', 'Herbalanceren per kwartaal', 'Winsten afromen naar de defensieve basis', 'Ethische screening bij nieuwe posities'].map(t => <div key={t} className="flex min-h-16 items-center gap-3 border-t border-[#e6eade] text-sm"><span className="text-[#64844d]"><Icon name="check" size={18} /></span>{t}</div>)}<div className="mt-6 rounded-xl bg-[#f0f3e9] p-5"><h3 className="font-medium">Over deze app</h3><p className="mt-2 text-sm leading-relaxed text-[#6c795f]">Transacties, maandtotalen en documenten zijn echt (uit de lokale datalaag in <code>public/data/</code>). Potjes, beleggingen en pensioenwaarden zijn n.t.b. — zie het functioneel design. Wijzigingen in de sessie worden niet opgeslagen.</p><button onClick={exportData} className="mt-4 flex min-h-11 items-center gap-2 rounded-lg border border-[#cbd5bf] bg-white px-4 text-sm"><Icon name="download" size={17} />Exporteer data als JSON</button></div></section>}
      <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#e3e8da] pt-5 text-[12px] text-[#7b8572]"><span>wytzig's boekhouding <span className="mx-2">·</span> Bewust beheren. Vrijer leven.</span><span>Local-first · transacties/documenten echt · potjes & beleggingen n.t.b.</span></footer>
    </main>
  </div>
}

// ---- Uitklapbare grote views op het dashboard ----

function InkomenView({ maanden, transacties, cbs, onClose }: { maanden: MaandTotaal[]; transacties: Transactie[]; cbs: ReturnType<typeof useCbsInflatie>; onClose: () => void }) {
  const [toonAlles, setToonAlles] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [mPos, setMPos] = useState<{ x: number; y: number } | null>(null)
  const [maandSel, setMaandSel] = useState<string | null>(null)
  const shown = toonAlles ? maanden : maanden.slice(-12)
  const perJaar = (jaar: number, tmb?: number) => {
    const ms = maanden.filter(m => m.jaar === jaar && (tmb === undefined || m.maand_nr <= tmb))
    let totaal = 0, salaris = 0
    for (const m of ms) { totaal += m.inkomsten; salaris += (m.inkomsten_per_categorie || {})['Salaris'] || 0 }
    return { totaal, salaris, overig: totaal - salaris, aantal: ms.length }
  }
  const j25 = perJaar(2025)
  const j26 = perJaar(2026)
  const laatste = maanden[maanden.length - 1]
  // appels met appels: vergelijk 2026 t/m vorige maand met 2025 t/m diezelfde maand (laatste maand loopt nog)
  const cmpNr = Math.max(1, (laatste?.maand_nr ?? 12) - 1)
  const j25tm = perJaar(2025, cmpNr)
  const j26tm = perJaar(2026, cmpNr)
  const groei = j25tm.totaal > 0 ? (j26tm.totaal / j25tm.totaal - 1) * 100 : null
  const cbsPeriode = (m: MaandTotaal) => `${m.jaar}M${String(m.maand_nr).padStart(2, '0')}`
  const cbsVals = maanden.filter(m => m.jaar === 2026 && m.maand_nr <= cmpNr).map(m => cbs.data[cbsPeriode(m)]).filter((v): v is number => typeof v === 'number')
  const cbsGem = cbsVals.length ? cbsVals.reduce((a, b) => a + b, 0) / cbsVals.length : null
  const yoy: Record<string, number> = {}
  for (const m of maanden.filter(x => x.jaar === 2026)) {
    const v25 = maanden.find(x => x.jaar === 2025 && x.maand_nr === m.maand_nr)
    if (v25 && v25.inkomsten > 0) yoy[m.maand] = (m.inkomsten / v25.inkomsten - 1) * 100
  }
  const top = [...maanden].sort((a, b) => b.inkomsten - a.inkomsten)[0]
  const maandSelData = maandSel ? maanden.find(m => m.maand === maandSel) ?? null : null
  // inkomsten-transacties van de geselecteerde maand, nieuwste eerst — voor de lijst rechtsonder
  const maandTx = maandSelData ? transacties.filter(t => t.value > 0 && !t.internal && (t.datum ?? '') >= (maandSelData.periode_start ?? '') && (t.datum ?? '') <= (maandSelData.periode_eind ?? '')).sort((a, b) => String(b.datum ?? b.date).localeCompare(String(a.datum ?? a.date))) : []
  // grafiek-geometrie — wide-screen: brede viewBox die via w-full meeschaalt
  const W = 1200, H = 340, L = 74, T = 40, B = 50
  const hasCbs = Object.keys(cbs.data).length > 0
  const R = W - (hasCbs ? 88 : 30) // rechter x-coördinaat van het tekenvlak; zonder CBS-as rechts minder marge
  const n = Math.max(shown.length, 1)
  const vmax = Math.max(...shown.map(m => m.inkomsten), 1)
  const yTop = niceTop(vmax)
  const step = (R - L) / n
  const cx = (i: number) => L + step * (i + 0.5)
  const bw = Math.min(58, step * 0.62)
  const Y = (v: number) => (H - B) - (v / yTop) * (H - B - T)
  const stap = labelStap(n)
  const toonLabel = (i: number) => i % stap === 0 || i === n - 1
  const toonWaarde = step >= 80 // bedrag boven de balk alleen als er echt ruimte is
  // 3-maands voortschrijdend gemiddelde = de zichtbare trendlijn over de balken
  const trend = shown.map((_, i) => { const w = shown.slice(Math.max(0, i - 2), i + 1); return w.reduce((a, m) => a + m.inkomsten, 0) / w.length })
  const trendPath = shown.length ? trend.map((v, i) => `${i === 0 ? 'M' : 'L'}${cx(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ') : ''
  // CBS inflatie op de rechteras
  const cAll = shown.map(m => cbs.data[cbsPeriode(m)]).filter((v): v is number => typeof v === 'number')
  const cmin = cAll.length ? Math.min(...cAll) : 0
  const cmax = cAll.length ? Math.max(...cAll) : 1
  const cLo = cmin - (cmax - cmin) * 0.15 - 0.1
  const cHi = cmax + (cmax - cmin) * 0.15 + 0.1
  const cspan = cHi - cLo || 1
  const Yc = (v: number) => (H - B) - ((v - cLo) / cspan) * (H - B - T)
  const cbsPunten = shown.map((m, i) => { const v = cbs.data[cbsPeriode(m)]; return typeof v === 'number' ? `${cx(i).toFixed(1)},${Yc(v).toFixed(1)}` : null }).filter((p): p is string => p !== null)
  const onMove = (e: UiMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * W
    setMPos({ x: e.clientX, y: e.clientY })
    setHover(Math.max(0, Math.min(n - 1, Math.round((x - L) / step - 0.5))))
  }
  const panel = 'opus-panel rounded-2xl border border-[#e5e8e1] bg-white'
  return <section className={`${panel} mb-6 p-6`} aria-label="Inkomen in detail">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-serif text-2xl">Inkomen in detail</h2><p className="mt-1 text-sm text-[#73806c]">Echt inkomen per kalendermaand (1e t/m einde van de maand), uit je ASN-transacties. {maanden.length > 0 && <>Data loopt van maand {maanden[0].maand} t/m {laatste?.maand} — oudere maanden volgen zodra de historische transactie-PDF's zijn omgezet.</>}</p></div>
      <div className="flex items-center gap-2">{maandSel && <button onClick={() => setMaandSel(null)} className="flex min-h-9 items-center gap-1.5 rounded-lg border border-[#c9d4bd] bg-white px-3 text-[13px] font-medium hover:bg-[#eef2e6]">maand {maandSel} <Icon name="close" size={12} /></button>}<button onClick={() => setToonAlles(!toonAlles)} className="min-h-9 rounded-lg border border-[#ccd6bd] bg-white px-3 text-[13px] font-medium hover:bg-[#eef2e6]">{toonAlles ? 'Toon laatste 12 maanden' : `Toon alles (${maanden.length} maanden)`}</button><button onClick={onClose} aria-label="Sluit inkomensweergave" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#ccd6bd] hover:bg-[#eef2e6]"><Icon name="close" size={16} /></button></div>
    </div>
    <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border border-[#e6eadb] bg-[#f8faf3] p-4"><p className="text-[12px] font-medium text-[#6e7a63]">Netto jaarinkomen 2025</p><p className="mt-1 text-xl font-semibold">{euro(j25.totaal)}</p><p className="mt-1 text-[12px] text-[#77836b]">loon incl. vakantie &amp; 13e maand: {euro(j25.salaris)} · overig: {euro(j25.overig)}</p></div>
      <div className="rounded-xl border border-[#e6eadb] bg-[#f8faf3] p-4"><p className="text-[12px] font-medium text-[#6e7a63]">Netto inkomsten 2026, jan t/m {String(cmpNr).padStart(2, '0')} (zelfde periode als 2025)</p><p className="mt-1 text-xl font-semibold">{euro(j26tm.totaal)}</p><p className="mt-1 text-[12px] text-[#77836b]">loon incl. vakantie &amp; 13e maand: {euro(j26tm.salaris)} · overig: {euro(j26tm.overig)} · maand {laatste?.maand} loopt nog: {euro(j26.totaal - j26tm.totaal)}</p></div>
      <div className="rounded-xl border border-[#e6eadb] bg-[#f8faf3] p-4"><p className="text-[12px] font-medium text-[#6e7a63]">Inkomensgroei 2026 vs 2025 (jan t/m {String(cmpNr).padStart(2, '0')})</p><p className={`mt-1 text-xl font-semibold ${groei !== null && cbsGem !== null ? (groei >= cbsGem ? 'text-[#4c6b3a]' : 'text-[#8a5a2d]') : ''}`}>{groei === null ? '—' : pctStr(groei)}</p><p className="mt-1 text-[12px] text-[#77836b]">{cbsGem !== null && groei !== null ? `CBS inflatie 2026 (gem. jan t/m ${String(cmpNr).padStart(2, '0')}): ${cbsGem.toFixed(1).replace('.', ',')}% → inkomen ${groei >= cbsGem ? 'steeg harder dan' : 'bleef achter bij'} de inflatie` : 'CBS inflatie wordt geladen…'}</p></div>
      <div className="rounded-xl border border-[#e6eadb] bg-[#f8faf3] p-4"><p className="text-[12px] font-medium text-[#6e7a63]">Gemiddeld inkomen per maand 2026 (jan t/m {String(cmpNr).padStart(2, '0')})</p><p className="mt-1 text-xl font-semibold">{euro(j26tm.aantal ? j26tm.totaal / j26tm.aantal : 0)}</p><p className="mt-1 text-[12px] text-[#77836b]">{top ? `hoogste maand: ${top.maand} (${euro(top.inkomsten)})` : ''}</p></div>
    </div>
    <div className="relative overflow-x-auto">
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[760px]" role="img" aria-label="Inkomen per maand: balken per maand, trendlijn (3-maands gemiddelde) en CBS inflatie op de rechteras" onMouseMove={onMove} onMouseLeave={() => { setHover(null); setMPos(null) }}>
      {[0, 1, 2, 3, 4].map(i => { const v = (yTop * i) / 4; const y = Y(v); const c = cLo + (cspan * i) / 4; return <g key={i}><line x1={L} x2={R} y1={y} y2={y} stroke={i === 0 ? '#dde3d0' : '#edf0e7'} strokeDasharray={i === 0 ? undefined : '3 4'} /><text x={L - 10} y={y + 4} fontSize="13" fill="#6b7562" textAnchor="end">{kEur(v)}</text>{hasCbs && <text x={R + 10} y={y + 4} fontSize="13" fill="#b07a3e">{c.toFixed(1).replace('.', ',')}%</text>}</g> })}
      {shown.map((m, i) => { const sel = maandSel === m.maand; return <g key={m.maand} className="cursor-pointer" onClick={() => { setMaandSel(sel ? null : m.maand); setHover(null) }}><rect x={cx(i) - bw / 2} y={Y(m.inkomsten)} width={bw} height={Math.max((H - B) - Y(m.inkomsten), m.inkomsten > 0 ? 2 : 0)} rx="5" fill={m.jaar === 2026 ? (hover === i ? '#3f6333' : '#527a41') : (hover === i ? '#9db488' : '#b3c49c')} stroke={sel ? '#2f4d40' : undefined} strokeWidth={sel ? 2.5 : undefined}><title>{`${m.maand} (${periodeGrenzen(m.jaar, m.maand_nr)}): ${euro(m.inkomsten)}${yoy[m.maand] !== undefined ? ` — ${pctStr(yoy[m.maand])} t.o.v. zelfde maand 2025` : ''} — klik om de transacties van deze maand te zien`}</title></rect>{toonWaarde && m.inkomsten > 0 && <text x={cx(i)} y={Y(m.inkomsten) - 7} fontSize="11.5" fill="#5c6b53" textAnchor="middle">{euro(m.inkomsten)}</text>}{toonLabel(i) && <text x={cx(i)} y={H - 14} fontSize="13" fill="#6b7562" textAnchor="middle">{maandLabel(m, i, n)}</text>}</g> })})
      {shown.length > 0 && <path d={trendPath} fill="none" stroke="#2f4d40" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
      {shown.map((m, i) => <circle key={`t-${m.maand}`} cx={cx(i)} cy={Y(trend[i])} r={hover === i ? 5 : 3.2} fill={hover === i ? '#2f4d40' : '#ffffff'} stroke="#2f4d40" strokeWidth="2"><title>{`trend (3-maands gemiddelde) t/m ${m.maand}: ${euro(trend[i])}`}</title></circle>)}
      {hover !== null && <line x1={cx(hover)} x2={cx(hover)} y1={T - 10} y2={H - B} stroke="#9fb08a" strokeDasharray="3 3" />}
      {hasCbs && cbsPunten.length > 1 && <polyline points={cbsPunten.join(' ')} fill="none" stroke="#c98a3d" strokeWidth="2.2" strokeDasharray="6 4" />}
      {hasCbs && shown.map((m, i) => { const v = cbs.data[cbsPeriode(m)]; return typeof v === 'number' ? <circle key={`c-${m.maand}`} cx={cx(i)} cy={Yc(v)} r="3" fill="#c98a3d"><title>{`${m.maand}: CBS inflatie ${v.toFixed(1).replace('.', ',')}% (jaarmutatie)`}</title></circle> : null })}
    </svg>
    {hover !== null && mPos && shown[hover] && <HoverTip x={mPos.x} y={mPos.y}><div className={tooltipValue}>{euro(shown[hover].inkomsten)}</div><div className={tooltipSub}>maand {maandLabel(shown[hover], hover, n)} · {periodeGrenzen(shown[hover].jaar, shown[hover].maand_nr)}{yoy[shown[hover].maand] !== undefined ? ` · ${pctStr(yoy[shown[hover].maand])} t.o.v. 2025` : ''}</div></HoverTip>}
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[12px] text-[#73806a]"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#527a41]" />inkomen 2026</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#b3c49c]" />inkomen 2025</span><span className="flex items-center gap-1.5"><span className="h-[2.5px] w-5 rounded bg-[#2f4d40]" />trend: 3-maands gemiddelde</span>{hasCbs && <span className="flex items-center gap-1.5"><span className="h-0 w-5 border-t-[2.5px] border-dashed border-[#c98a3d]" />CBS inflatie (jaarmutatie, rechteras)</span>}</div>
    {maanden[0]?.periode_start === '2025-01-01' && <p className="mt-2 text-[12px] text-[#8a9179]">Let op: de CSV-export start op 2025-01-01 — januari 2025 is compleet, maar er is geen data van vóór 2025.</p>}
    {Object.keys(yoy).length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{Object.entries(yoy).map(([maand, v]) => <span key={maand} className={`rounded px-1.5 py-1 text-[11px] font-medium ${v >= 0 ? 'bg-[#edf3e7] text-[#526d3d]' : 'bg-[#faeee7] text-[#8a4a2d]'}`}>{maand}: {pctStr(v)} t.o.v. {maand.slice(0, 2)}-25</span>)}</div>}
    <div className={`mt-5 grid gap-6 ${maandSel ? 'xl:grid-cols-[1fr_1.4fr]' : ''}`}>
      <div className="max-h-56 overflow-y-auto rounded-xl border border-[#edf0e7] pr-2">{(maandSel ? [...maanden].reverse().filter(m => m.maand === maandSel) : [...maanden].reverse()).map(m => <button key={m.maand} type="button" onClick={() => setMaandSel(m.maand === maandSel ? null : m.maand)} title={maandSel === m.maand ? 'Klik om de maandselectie te wissen' : `Klik om de transacties van maand ${m.maand} te tonen`} className={`flex w-full items-center justify-between border-b border-[#f1f3ea] px-3 py-2 text-left text-[13px] last:border-0 hover:bg-[#f2f4ec] ${maandSel === m.maand ? 'bg-[#eef3e4] ring-1 ring-inset ring-[#b9cba4]' : ''}`}><span className="text-[#5f6d55]">maand {m.maand} · {periodeGrenzen(m.jaar, m.maand_nr)}</span><span className="font-medium">{euro(m.inkomsten)}{yoy[m.maand] !== undefined && <span className={`ml-2 text-[11px] ${yoy[m.maand] >= 0 ? 'text-[#526d3d]' : 'text-[#8a4a2d]'}`}>{pctStr(yoy[m.maand])}</span>}</span></button>)}</div>
      {maandSel && maandSelData && <aside className="max-h-56 overflow-y-auto rounded-xl border border-[#cfe0bd] bg-[#f4f8ee]" aria-label={`Inkomstentransacties van maand ${maandSel}`}>
        <div className="sticky top-0 z-10 border-b border-[#dfe8cf] bg-[#e9f2df] px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[13px] font-semibold text-[#3c5a2e]">Inkomsten — maand {maandSel}</h3><span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[#4c6b3a]">{maandTx.length} stuks · + {euro(maandTx.reduce((a, t) => a + t.value, 0))}</span></div>
          <p className="mt-1 text-[11px] text-[#6d7f5c]">{periodeGrenzen(maandSelData.jaar, maandSelData.maand_nr)} — klik nogmaals op de maand (grafiek of lijst) om terug te gaan.</p>
        </div>
        {maandTx.length === 0 && <p className="px-3 py-4 text-[12px] text-[#77836b]">Geen inkomsten in deze maand.</p>}
        {maandTx.map((t, i) => <div key={`${t.datum ?? t.date}-${i}`} className="flex items-center gap-3 border-b border-[#e4ecd6] px-3 py-2.5 text-[12px] last:border-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#4c6b3a]"><Icon name={t.icon || 'wallet'} size={15} /></span>
          <div className="min-w-0 flex-1"><p className="truncate font-medium text-[#33452a]" title={t.name}>{t.name}</p><p className="mt-0.5 text-[11px] text-[#7d8f6d]">{t.date} · {t.category} · {t.account}</p></div>
          <span className="shrink-0 font-medium tabular-nums text-[#4c6b3a]">+ {euro(t.value)}</span>
        </div>)}
      </aside>}
    </div>
    <div className="mt-5 rounded-xl border border-[#e3e8d8] bg-[#f8faf3] p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><strong>CBS inflatie (jaarmutatie CPI, tabel {CBS_TABLE})</strong>{cbs.lastFetch && <span className="ml-2 text-[12px] font-normal text-[#75816c]">opgehaald {new Date(cbs.lastFetch).toLocaleString('nl-NL')} · {cbs.source === 'cache' ? 'uit 24u browser-cache' : 'live'}</span>}</div>
        <button onClick={cbs.reload} disabled={cbs.status === 'loading'} className="flex min-h-9 items-center gap-2 rounded-lg border border-[#c9d4b8] bg-white px-3 text-[13px] font-medium hover:bg-[#eef2e6] disabled:opacity-50"><Icon name="refresh" size={15} />{cbs.status === 'loading' ? 'Ophalen…' : 'CBS-data opnieuw laden'}</button>
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-[#6d7a63]"><strong>Hoe vaak mag je dit fetchen?</strong> CBS publiceert geen harde rate-limit, maar wel fair use: queries met meer dan 10.000 records worden geweigerd (HTTP 500). Daarom houdt deze app zelf een strikte limiet aan: <strong>maximaal 1 request per 60 seconden</strong>, plus een <strong>24-uurs cache</strong> in je browser (localStorage). Bij te veel requests (HTTP 429) of een andere fout verschijnt hieronder een expliciete melding — de laatst gecachte data blijft dan zichtbaar.</p>
      {cbs.status === 'error' && <div role="alert" className="mt-2 rounded-lg border border-[#e3c2b8] bg-[#faeee7] px-3 py-2 text-[13px] font-medium text-[#8a4a2d]">{cbs.error}</div>}
      {cbs.status === 'ok' && <p className="mt-2 text-[12px] text-[#75816c]">Bron: datasets.cbs.nl (OData v4, CORS-vrij) · tabel {CBS_TABLE} · maat {CBS_MEASURE} (jaarmutatie CPI) · categorie {CBS_CATEGORIE} (alle bestedingen) · {Object.keys(cbs.data).length} maanden geladen · recentste: {(() => { const ks = Object.keys(cbs.data).sort(); const k = ks[ks.length - 1]; return k ? `${k}: ${cbs.data[k].toFixed(1).replace('.', ',')}%` : '—' })()}</p>}
    </div>
  </section>
}

function UitgavenView({ maanden, transacties, onClose }: { maanden: MaandTotaal[]; transacties: Transactie[]; onClose: () => void }) {
  const [range, setRange] = useState('1J')
  const [hover, setHover] = useState<number | null>(null)
  const [mPos, setMPos] = useState<{ x: number; y: number } | null>(null)
  const [categorie, setCategorie] = useState<string | null>(null)
  const [maandSel, setMaandSel] = useState<string | null>(null)
  const [openCat, setOpenCat] = useState(true)
  const [openMaanden, setOpenMaanden] = useState(true)
  const [alleDicht, setAlleDicht] = useState(false)
  const [maandKey, setMaandKey] = useState(0)
  // categorie-filter actief -> maand-overzicht automatisch inklappen, zodat de transactielijst de focus krijgt
  useEffect(() => { setOpenMaanden(!categorie) }, [categorie])
  const shown = maanden.slice(-RANGES[range])
  const laatste = maanden[maanden.length - 1]
  // waarden per maand: het maandtotaal, of alleen de geselecteerde categorie als er gefilterd is
  const waarden = shown.map(m => categorie ? (m.uitgaven_per_categorie?.[categorie] ?? 0) : m.uitgaven)
  const W = 1200, H = 340, L = 74, T = 40, B = 50, R = W - 30
  const n = Math.max(shown.length, 1)
  const vmax = Math.max(...waarden, 1)
  const yTop = niceTop(vmax)
  const step = (R - L) / n
  const cx = (i: number) => L + step * (i + 0.5)
  const bw = Math.min(58, step * 0.62)
  const Y = (v: number) => (H - B) - (v / yTop) * (H - B - T)
  const stap = labelStap(n)
  const toonLabel = (i: number) => i % stap === 0 || i === n - 1
  const toonWaarde = step >= 80
  const trend = waarden.map((_, i) => { const w = waarden.slice(Math.max(0, i - 2), i + 1); return w.reduce((a, b) => a + b, 0) / w.length })
  const trendPath = shown.length ? trend.map((v, i) => `${i === 0 ? 'M' : 'L'}${cx(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ') : ''
  const onMove = (e: UiMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * W
    setMPos({ x: e.clientX, y: e.clientY })
    setHover(Math.max(0, Math.min(n - 1, Math.round((x - L) / step - 0.5))))
  }
  const panel = 'opus-panel rounded-2xl border border-[#e5e8e1] bg-white'
  const maandRij = [...maanden].reverse()
  // Totalen per categorie, geteld vanaf de transactielijst op kalenderbasis:
  // 2026 = 1 jan t/m de laatste transactiedatum; voor de Δ% 2025 t/m dezelfde datum; plus volledig jaar 2025
  const txUit = transacties.filter(t => t.value < 0)
  const lastDatum = txUit.reduce((m, t) => (t.datum ?? '') > m ? (t.datum ?? '') : m, '')
  const thisYear = Number(lastDatum.slice(0, 4)) || new Date().getFullYear()
  const prevYear = thisYear - 1
  const perCatTx = (from: string, to: string) => {
    const acc: Record<string, number> = {}
    for (const t of txUit) { const d = t.datum ?? ''; if (d >= from && d <= to) acc[t.category] = (acc[t.category] ?? 0) + Math.abs(t.value) }
    return acc
  }
  const cat26tm = perCatTx(`${thisYear}-01-01`, lastDatum)
  const cat25tm = perCatTx(`${prevYear}-01-01`, `${prevYear}-${lastDatum.slice(5)}`)
  const cat25 = perCatTx(`${prevYear}-01-01`, `${prevYear}-12-31`)
  // datumlabels direct uit de ISO-string opgebouwd (geen Date/timezone-afhankelijkheid)
  const fmtKort = (iso: string) => { const [, m, d] = iso.split('-'); return `${Number(d)} ${MAAND_KORT[Number(m) - 1]}` }
  const fmtLang = (iso: string) => { const [y, m, d] = iso.split('-'); return `${Number(d)} ${MAAND_KORT[Number(m) - 1]} ${y}` }
  const ld26 = lastDatum ? fmtLang(lastDatum) : '—'
  const ld25 = lastDatum ? fmtLang(`${prevYear}-${lastDatum.slice(5)}`) : '—'
  const ld26k = lastDatum ? fmtKort(lastDatum) : '—'
  const ld25k = lastDatum ? fmtKort(`${prevYear}-${lastDatum.slice(5)}`) : '—'
  const catRows = Object.keys({ ...cat25, ...cat26tm })
    .map(c => ({ c, t26tm: cat26tm[c] ?? 0, t25tm: cat25tm[c] ?? 0, t25: cat25[c] ?? 0 }))
    .map(r => ({ ...r, yoy: r.t25tm > 0 ? (r.t26tm / r.t25tm - 1) * 100 : null }))
    .sort((a, b) => (b.t26tm + b.t25tm) - (a.t26tm + a.t25tm))
  const catMax = catRows.length ? Math.max(...catRows.map(r => Math.max(r.t26tm, r.t25tm))) : 1
  const tot26tm = catRows.reduce((a, r) => a + r.t26tm, 0)
  const tot25tm = catRows.reduce((a, r) => a + r.t25tm, 0)
  const tot25 = catRows.reduce((a, r) => a + r.t25, 0)
  const totYoy = tot25tm > 0 ? (tot26tm / tot25tm - 1) * 100 : null
  // transacties van de geselecteerde categorie (en maand als die geselecteerd is), nieuwste eerst — voor de lijst rechtsonder
  const maandSelData = maandSel ? maanden.find(m => m.maand === maandSel) ?? null : null
  const maandSelTot = maandSelData?.uitgaven ?? 0
  const catTx = categorie ? transacties.filter(t => t.category === categorie && t.value < 0 && !t.internal && (!maandSelData || ((t.datum ?? '') >= (maandSelData.periode_start ?? '') && (t.datum ?? '') <= (maandSelData.periode_eind ?? '')))).sort((a, b) => String(b.datum ?? b.date).localeCompare(String(a.datum ?? a.date))) : []
  return <section className={`${panel} mb-6 p-6`} aria-label="Uitgaven in detail">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-serif text-2xl">Uitgaven in detail{categorie && <span className="text-[#8a5a2d]"> — {categorie}</span>}{maandSel && <span className="text-[#5f6d55]"> · maand {maandSel}</span>}</h2><p className="mt-1 text-sm text-[#73806c]">Echte uitgaven per kalendermaand (1e t/m einde van de maand) en per categorie per maand — klik een maand open voor de verdeling. {categorie && <span className="font-medium text-[#8a5a2d]">De grafiek hierboven toont alleen categorie “{categorie}”.</span>}</p></div>
      <div className="flex items-center gap-2">{maandSel && <button onClick={() => setMaandSel(null)} className="flex min-h-9 items-center gap-1.5 rounded-lg border border-[#c9d4bd] bg-white px-3 text-[13px] font-medium hover:bg-[#eef2e6]">maand {maandSel} <Icon name="close" size={12} /></button>}{categorie && <button onClick={() => { setCategorie(null); setHover(null) }} className="min-h-9 rounded-lg border border-[#e0cfa8] bg-[#faf3e6] px-3 text-[13px] font-medium text-[#8a5a2d] hover:bg-[#f3ead9]">← Alle uitgaven</button>}<div className="flex rounded-lg bg-[#f2f4ed] p-1">{Object.keys(RANGES).map(r => <button key={r} onClick={() => { setRange(r); setHover(null) }} aria-pressed={range === r} className={`min-h-9 min-w-10 rounded-md px-2.5 text-[12px] ${range === r ? 'bg-white font-semibold shadow-sm' : 'text-[#75816e]'}`}>{r}</button>)}</div><button onClick={onClose} aria-label="Sluit uitgavenweergave" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#ccd6bd] hover:bg-[#eef2e6]"><Icon name="close" size={16} /></button></div>
    </div>
    <div className="relative overflow-x-auto">
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[760px]" role="img" aria-label={categorie ? `Uitgaven per maand — categorie ${categorie}: balken met trendlijn; beweeg eroverheen voor het exacte bedrag` : 'Uitgaven per maand: balken per maand met trendlijn; beweeg eroverheen voor het exacte bedrag'} onMouseMove={onMove} onMouseLeave={() => { setHover(null); setMPos(null) }}>
      {[0, 1, 2, 3, 4].map(i => { const v = (yTop * i) / 4; const y = Y(v); return <g key={i}><line x1={L} x2={R} y1={y} y2={y} stroke={i === 0 ? '#dde3d0' : '#edf0e7'} strokeDasharray={i === 0 ? undefined : '3 4'} /><text x={L - 10} y={y + 4} fontSize="13" fill="#6b7562" textAnchor="end">{kEur(v)}</text></g> })}
      {shown.map((m, i) => { const actueel = m.maand === laatste?.maand; const w = waarden[i]; const sel = maandSel === m.maand; return <g key={m.maand} className="cursor-pointer" onClick={() => { setMaandSel(sel ? null : m.maand); setHover(null) }}><rect x={cx(i) - bw / 2} y={Y(w)} width={bw} height={Math.max((H - B) - Y(w), w > 0 ? 1 : 0)} rx="5" fill={actueel ? (hover === i ? '#6f451f' : '#8a5a2d') : (hover === i ? '#b28a52' : '#c9a06b')} stroke={sel ? '#2f4d40' : undefined} strokeWidth={sel ? 2.5 : undefined}><title>{`${m.maand} (${periodeGrenzen(m.jaar, m.maand_nr)}): ${categorie ? `${euro(w)} aan “${categorie}” (totaal maand: ${euro(m.uitgaven)})` : euro(m.uitgaven)} — klik om de categorieën van deze maand te tonen`}</title></rect>{toonWaarde && w > 0 && <text x={cx(i)} y={Y(w) - 7} fontSize="11.5" fill="#7a6a4d" textAnchor="middle">{euro(w)}</text>}{toonLabel(i) && <text x={cx(i)} y={H - 14} fontSize="13" fill="#6b7562" textAnchor="middle">{maandLabel(m, i, n)}</text>}</g> })}
      {shown.length > 0 && <path d={trendPath} fill="none" stroke="#6b4a26" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
      {shown.map((m, i) => <circle key={`t-${m.maand}`} cx={cx(i)} cy={Y(trend[i])} r={hover === i ? 5 : 3.2} fill={hover === i ? '#6b4a26' : '#ffffff'} stroke="#6b4a26" strokeWidth="2"><title>{`trend (3-maands gemiddelde) t/m ${m.maand}: ${euro(trend[i])}`}</title></circle>)}
      {hover !== null && <line x1={cx(hover)} x2={cx(hover)} y1={T - 10} y2={H - B} stroke="#c4a06a" strokeDasharray="3 3" />}
    </svg>
    {hover !== null && mPos && shown[hover] && <HoverTip x={mPos.x} y={mPos.y}><div className={tooltipValue}>{euro(waarden[hover])}{categorie && <span className="text-[11px] font-normal"> in {categorie}</span>}</div><div className={tooltipSub}>maand {maandLabel(shown[hover], hover, n)} · {periodeGrenzen(shown[hover].jaar, shown[hover].maand_nr)}{categorie ? ` · totaal maand: ${euro(shown[hover].uitgaven)}` : ''}</div></HoverTip>}
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[12px] text-[#73806a]"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#c9a06b]" />{categorie ? `uitgaven per maand — ${categorie}` : 'uitgaven per maand'}</span><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#8a5a2d]" />huidige maand ({laatste?.maand})</span><span className="inline-flex items-center gap-1.5"><span className="h-[2.5px] w-5 rounded bg-[#6b4a26]" />trend: 3-maands gemiddelde</span></div>
    <section className="mt-6" aria-label="Totalen per categorie per jaar">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <button type="button" onClick={() => setOpenCat(o => !o)} aria-expanded={openCat} className="flex min-h-11 items-center gap-2 text-left"><Icon name={openCat ? 'down' : 'right'} size={14} /><h3 className="font-semibold">Totalen per categorie</h3>{!openCat && <span className="text-[12px] font-normal text-[#8a9179]">ingeklapt · 2026 t/m {ld26k}: {euro(tot26tm)}</span>}</button>
        <p className="text-[12px] text-[#8a9179]">Geteld vanaf je transactielijst (laatste transactiedatum: {lastDatum}). Kolom 2: 2026 van 1 jan t/m {ld26}. Kolom 3: 2025 van 1 jan t/m {ld25} — zelfde periode, dus een eerlijke Δ%. Kolom 4: 2025 hele jaar (1 jan t/m 31 dec 2025). Klik een rij om de grafiek hierboven te filteren.</p>
      </div>
      {openCat && <div className="overflow-x-auto rounded-xl border border-[#edf0e7]">
        <div className={maandSel ? 'min-w-[1040px]' : 'min-w-[920px]'}>
          <div className="flex items-center gap-3 border-b border-[#e8ebdf] bg-[#f6f8f1] px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-[#5f6d55]"><span className="w-44 shrink-0">Categorie</span><span className="min-w-24 flex-1">Verdeling</span>{maandSel && <span className="w-24 shrink-0 text-right">{maandSel}</span>}<span className="w-40 shrink-0 text-right">2026: 1 jan – {ld26k}</span><span className="w-40 shrink-0 text-right">2025: 1 jan – {ld25k}</span><span className="w-16 shrink-0 text-right">Δ%</span><span className="w-40 shrink-0 text-right">2025: hele jaar</span></div>
          <div className="flex items-center gap-3 border-b border-[#e8ebdf] bg-[#fbfcf6] px-3 py-2 text-[13px] font-semibold"><span className="w-44 shrink-0">Totaal</span><span className="min-w-24 flex-1" />{maandSel && <span className="w-24 shrink-0 text-right tabular-nums">{euro(maandSelTot)}</span>}<span className="w-40 shrink-0 text-right tabular-nums">{euro(tot26tm)}</span><span className="w-40 shrink-0 text-right tabular-nums text-[#77836b]">{euro(tot25tm)}</span><span className={`w-16 shrink-0 text-right ${totYoy !== null && totYoy >= 0 ? 'text-[#8a4a2d]' : 'text-[#526d3d]'}`}>{totYoy === null ? '—' : pctStr(totYoy)}</span><span className="w-40 shrink-0 text-right tabular-nums text-[#77836b]">{euro(tot25)}</span></div>
          {catRows.map(r => <button key={r.c} type="button" onClick={() => { setCategorie(r.c === categorie ? null : r.c); setHover(null) }} title={r.c === categorie ? 'Klik om het categorie-filter te verwijderen' : `Filter de grafiek op “${r.c}”`} className={`flex w-full items-center gap-3 border-b border-[#f1f3ea] px-3 py-2 text-left text-[13px] last:border-0 hover:bg-[#f4f0e4] ${r.c === categorie ? 'bg-[#f3ead9] ring-1 ring-inset ring-[#d9c49a]' : ''}`}>
            <span className="w-44 shrink-0 truncate font-medium" title={r.c}>{r.c}</span>
            <span className="min-w-24 flex-1"><span className="block h-2.5 rounded bg-[#eef1e7]"><span className={`block h-2.5 rounded ${r.c === categorie ? 'bg-[#8a5a2d]' : 'bg-[#a9854f]'}`} style={{ width: `${Math.max((Math.max(r.t26tm, r.t25tm) / catMax) * 100, 2)}%` }} /></span></span>
            {maandSel && <span className="w-24 shrink-0 text-right tabular-nums text-[#8a6a3a]">{euro(maandSelData?.uitgaven_per_categorie?.[r.c] ?? 0)}</span>}
            <span className="w-40 shrink-0 text-right tabular-nums">{euro(r.t26tm)}</span>
            <span className="w-40 shrink-0 text-right tabular-nums text-[#77836b]">{euro(r.t25tm)}</span>
            <span className={`w-16 shrink-0 text-right font-medium ${r.yoy === null ? 'text-[#a9a294]' : r.yoy >= 0 ? 'text-[#8a4a2d]' : 'text-[#526d3d]'}`}>{r.yoy === null ? 'nieuw' : pctStr(r.yoy)}</span>
            <span className="w-40 shrink-0 text-right tabular-nums text-[#77836b]">{euro(r.t25)}</span>
          </button>)}
        </div>
      </div>}
    </section>
    {categorie && <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-xl border border-[#e3d5bd] bg-[#faf3e6] px-4 py-3 text-[13px] text-[#6b4a26]"><span><strong>{categorie}</strong> over de getoonde periode ({range}): <strong className="tabular-nums">{euro(shown.reduce((a, m) => a + (m.uitgaven_per_categorie?.[categorie] ?? 0), 0))}</strong></span><span>gemiddeld per maand: <strong className="tabular-nums">{euro(shown.length ? shown.reduce((a, m) => a + (m.uitgaven_per_categorie?.[categorie] ?? 0), 0) / shown.length : 0)}</strong></span><button onClick={() => setCategorie(null)} className="ml-auto min-h-9 rounded-lg border border-[#e0cfa8] bg-white px-3 text-[12px] font-medium hover:bg-[#f3ead9]">← Terug naar alle uitgaven</button></div>}
    <p className="mt-5 text-[12px] text-[#8a9179]">Klik op een balk in de grafiek om de categorieën en bedragen van die maand te zien (jaartotalen blijven in de tabel). Klik op een categorie in de tabel of maandlijst om de grafiek én de transactielijst daarop te filteren — klik nogmaals (of “← Alle uitgaven”) om terug te gaan.</p>
    <div className={`mt-2 grid gap-6 ${categorie ? 'xl:grid-cols-[1.5fr_1fr]' : ''}`}>
      <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpenMaanden(o => !o)} aria-expanded={openMaanden} className="flex min-h-11 items-center gap-2 text-left"><Icon name={openMaanden ? 'down' : 'right'} size={14} /><span className="font-semibold">Per maand</span><span className="text-[12px] text-[#8a9179]">kalendermaand: 1e t/m laatste dag — klik een maand open voor de categorieën</span></button>
        {openMaanden && <button type="button" onClick={() => { setAlleDicht(v => !v); setMaandKey(k => k + 1) }} className="ml-auto min-h-9 rounded-lg border border-[#ccd6bd] bg-white px-3 text-[12px] font-medium hover:bg-[#eef2e6]">{alleDicht ? 'Maanden uitklappen' : 'Alle maanden inklappen'}</button>}
      </div>
      {openMaanden && <div className="max-h-96 overflow-y-auto rounded-xl border border-[#edf0e7] pr-2">{(maandSel ? maandRij.filter(m => m.maand === maandSel) : maandRij).map((m, idx) => {
        const cats = Object.entries(m.uitgaven_per_categorie || {}).sort((a, b) => b[1] - a[1])
        const max = cats.length ? cats[0][1] : 1
        const catVal = categorie ? (m.uitgaven_per_categorie?.[categorie] ?? 0) : null
        return <details key={`${m.maand}-${maandKey}`} ref={(el) => { if (el) el.open = idx === 0 && !alleDicht }} className="border-b border-[#edf0e7] last:border-0"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-[13px] [&::-webkit-details-marker]:hidden"><span className="font-medium">maand {MAAND_KORT[m.maand_nr - 1]} {m.jaar} · {periodeGrenzen(m.jaar, m.maand_nr)}</span><span className="flex items-center gap-2"><span className="font-medium tabular-nums">{categorie ? `${euro(catVal ?? 0)} van ${euro(m.uitgaven)}` : euro(m.uitgaven)}</span><Icon name="down" size={14} /></span></summary>
          <div className="px-3 pb-3">{cats.length === 0 && <p className="text-[12px] text-[#77836b]">Geen uitgaven in deze maand.</p>}{cats.map(([c, v]) => <button key={c} type="button" onClick={() => setCategorie(c === categorie ? null : c)} title={c === categorie ? 'Klik om het categorie-filter te verwijderen' : `Filter de grafiek op “${c}”`} className={`mb-1.5 flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-[12px] hover:bg-[#f4f0e4] ${c === categorie ? 'bg-[#f3ead9] ring-1 ring-[#d9c49a]' : ''}`}><span className="w-40 shrink-0 truncate text-[#5f6d55]" title={c}>{c}</span><div className="h-2.5 min-w-8 flex-1 rounded bg-[#eef1e7]"><div className={`h-2.5 rounded ${c === categorie ? 'bg-[#8a5a2d]' : 'bg-[#a9854f]'}`} style={{ width: `${Math.max((v / max) * 100, 2)}%` }} /></div><span className="w-24 shrink-0 text-right font-medium tabular-nums">{euro(v)}</span></button>)}</div>
        </details>
      })}</div>}
      </div>
      {categorie && <aside className="max-h-96 overflow-y-auto rounded-xl border border-[#e3d5bd] bg-[#fbf7ee]" aria-label={`Transacties in categorie ${categorie}`}>
        <div className="sticky top-0 z-10 border-b border-[#e8dfc8] bg-[#f6efdd] px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[13px] font-semibold text-[#6b4a26]">Transacties — {categorie}{maandSel ? ` · ${maandSel}` : ''}</h3><span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[#8a6a3a]">{catTx.length} stuks · − {euro(catTx.reduce((a, t) => a + Math.abs(t.value), 0))}</span></div>
          <p className="mt-1 text-[11px] text-[#8a7a5a]">Transacties met categorie “{categorie}”{maandSel ? ` in maand ${maandSel} (${periodeGrenzen(maandSelData?.jaar ?? 0, maandSelData?.maand_nr ?? 1)})` : ''}, nieuwste eerst.</p>
        </div>
        {catTx.length === 0 && <p className="px-3 py-4 text-[12px] text-[#77836b]">Geen transacties in deze categorie.</p>}
        {catTx.map((t, i) => <div key={`${t.datum ?? t.date}-${i}`} className="flex items-center gap-3 border-b border-[#f1ead9] px-3 py-2.5 text-[12px] last:border-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#8a6a3a]"><Icon name={t.icon || 'bag'} size={15} /></span>
          <div className="min-w-0 flex-1"><p className="truncate font-medium text-[#4a3d28]" title={t.name}>{t.name}</p><p className="mt-0.5 text-[11px] text-[#8a7a5a]">{t.date} · {t.account}</p></div>
          <span className="shrink-0 font-medium tabular-nums text-[#6b4a26]">− {euro(Math.abs(t.value))}</span>
        </div>)}
      </aside>}
    </div>
  </section>
}

function TransactionList({ items }: { items: Transactie[] }) {
  return <div>{items.length === 0 && <p className="py-8 text-sm text-[#6d7961]">Geen transacties gevonden.</p>}{items.map((t, i) => <div key={`${t.name}-${i}`} className="flex items-center gap-3 border-b border-[#edf0e7] py-4 last:border-0"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f1f3ec] text-[#6d7c61]"><Icon name={t.icon} size={18} /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{t.name}</p><p className="mt-1 text-[12px] text-[#78836f]">{t.category} · {t.account}</p></div><span className="hidden text-sm text-[#798570] sm:block">{t.date}</span><span className={`min-w-28 text-right text-sm font-medium tabular-nums ${t.value > 0 ? 'text-[#567642]' : ''}`}>{t.value > 0 ? '+ ' : '− '}{euro(Math.abs(t.value))}</span></div>)}</div>
}
function Search({ value, setValue, placeholder }: { value: string; setValue: (v: string) => void; placeholder: string }) {
  return <label className="mb-4 flex items-center gap-3 rounded-lg border border-[#dfe5d6] bg-[#fafbf7] px-4 text-[#76836b]"><Icon name="search" size={18} /><input aria-label="Zoeken" value={value} onChange={e => setValue(e.target.value)} placeholder={placeholder} className="min-h-12 w-full bg-transparent text-sm outline-none" /></label>
}
export default App

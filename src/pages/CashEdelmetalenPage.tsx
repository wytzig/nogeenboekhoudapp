import { useEffect, useMemo, useState, type MouseEvent as UiMouseEvent } from 'react'
import { Icon } from '../lib/icons'
import { fetchMarktSerie, kanHandmatigVerversen, type KoersData, type MarktSerie } from '../lib/marktdata'

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
const pctStr = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')}%`
const kEur = (v: number) => v >= 1000 ? `€ ${(v / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}k` : `€ ${Math.round(v)}`
const niceTop = (vmax: number) => { const raw = Math.max(vmax, 1) * 1.15; const base = Math.pow(10, Math.floor(Math.log10(raw))); const s = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(x => x * base >= raw) ?? 10; return s * base }
const parseNr = (s: string) => { const n = parseFloat(s.replace(',', '.')); return isNaN(n) ? 0 : n }
const fmtDatumKort = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(2, 4)}`

export const CASH_EDELMETALEN_LS_KEY = 'opus-cash-edelmetalen-v1'

type Posities = { goud_oz: number; zilver_oz: number; cash_eur: number; savedAt?: number }
type BronData = { bron?: string; gegenereerd?: string; cash_eur: number | null; zilver_oz: number | null; goud_oz: number | null; notities?: string[] }
type SerieState = KoersData | { error: string }
type DagRow = { datum: string; goudUsd: number; zilverUsd: number; fx: number; goud: number; zilver: number; cash: number; totaal: number }

const SERIES: MarktSerie[] = [
  { id: 'gold', naam: 'Goud (XAU/USD)', yahoo: ['GC=F'], stooq: ['xauusd'], valuta: 'USD', eenheid: 'per oz' },
  { id: 'zilver', naam: 'Zilver (XAG/USD)', yahoo: ['SI=F'], stooq: ['xagusd'], valuta: 'USD', eenheid: 'per oz' },
  { id: 'eurusd', naam: 'EUR/USD', yahoo: ['EURUSD=X'], stooq: ['eurusd'], valuta: 'USD', eenheid: 'per EUR', frankfurter: { base: 'EUR', symbol: 'USD', from: '2020-01-01' } },
]
const RANGES: Record<string, number> = { '1M': 30, '3M': 91, '6M': 182, '1J': 365, '5J': 1827, 'Alles': 999999 }
const KLEUR = { goud: '#c9973b', zilver: '#9aa39b', fx: '#5f7f4a', cash: '#7d9566', totaal: '#2f4d40' }
const panel = 'opus-panel rounded-2xl border border-[#e5e8e1] bg-white'

function Spark({ punten, kleur, width = 90, height = 28 }: { punten: number[]; kleur: string; width?: number; height?: number }) {
  if (punten.length < 2) return null
  const min = Math.min(...punten), max = Math.max(...punten), span = max - min || 1
  const pts = punten.map((v, i) => `${((i / (punten.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`).join(' ')
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0" aria-hidden="true"><polyline points={pts} fill="none" stroke={kleur} strokeWidth="1.6" /></svg>
}

// ---- interactieve lijngrafiek met hover-crosshair + tooltip ----
function SerieChart({ titel, data, kleur, yFmt }: { titel: string; data: { datum: string; slot: number }[]; kleur: string; yFmt: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 1200, H = 300, L = 78, R = 18, T = 18, B = 34
  const n = Math.max(data.length, 1)
  if (data.length < 2) return <p className="py-6 text-sm text-[#77836b]">Niet genoeg history.</p>
  const vals = data.map(d => d.slot)
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1
  const lo = min - span * 0.08, hi = max + span * 0.08
  const X = (i: number) => L + (i / (n - 1 || 1)) * (W - L - R)
  const Y = (v: number) => H - B - ((v - lo) / (hi - lo || 1)) * (H - T - B)
  const path = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${X(i).toFixed(1)} ${Y(d.slot).toFixed(1)}`).join(' ')
  const onMove = (e: UiMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * W
    setHover(Math.max(0, Math.min(n - 1, Math.round((x - L) / (W - L - R) * (n - 1)))))
  }
  const stap = Math.max(1, Math.ceil(n / 12))
  return <div className="relative overflow-x-auto">
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[700px]" role="img" aria-label={titel} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      {[0, 1, 2, 3, 4].map(i => { const v = lo + ((hi - lo) * i) / 4; const y = Y(v); return <g key={i}><line x1={L} x2={W - R} y1={y} y2={y} stroke="#edf0e7" strokeDasharray="3 4" /><text x={L - 8} y={y + 4} fontSize="11" fill="#7b8575" textAnchor="end">{yFmt(v)}</text></g> })}
      <path d={`${path} L${X(n - 1)} ${H - B} L${X(0)} ${H - B} Z`} fill={kleur} opacity="0.12" />
      <path d={path} fill="none" stroke={kleur} strokeWidth="2.4" />
      {data.map((d, i) => <circle key={d.datum} cx={X(i)} cy={Y(d.slot)} r={hover === i ? 5 : 0} fill={kleur}><title>{`${d.datum}: ${yFmt(d.slot)}`}</title></circle>)}
      {hover !== null && <line x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} stroke="#9fb08a" strokeDasharray="3 3" />}
      {data.map((d, i) => i % stap === 0 || i === n - 1 ? <text key={d.datum} x={X(i)} y={H - 8} fontSize="11" fill="#7b8575" textAnchor="middle">{fmtDatumKort(d.datum)}</text> : null)}
    </svg>
    {hover !== null && data[hover] && <div className="pointer-events-none absolute z-10 rounded-lg border border-[#d8dfc9] bg-white/95 px-3 py-2 text-center shadow-md" style={{ left: `${(X(hover) / W) * 100}%`, top: `${(Y(data[hover].slot) / H) * 100}%`, transform: 'translate(-50%, calc(-100% - 12px))' }}><div className="whitespace-nowrap text-[13px] font-semibold text-[#2f4d40]">{yFmt(data[hover].slot)}</div><div className="whitespace-nowrap text-[11px] text-[#6d7a63]">{fmtDatumKort(data[hover].datum)}</div></div>}
  </div>
}

// ---- gestapelde area-grafiek: waarde over tijd per component (cash / zilver / goud) ----
function StackChart({ data }: { data: DagRow[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 1200, H = 360, L = 78, R = 18, T = 18, B = 34
  const n = Math.max(data.length, 1)
  if (data.length < 2) return <p className="py-6 text-sm text-[#77836b]">Niet genoeg history.</p>
  const yTop = niceTop(Math.max(...data.map(d => d.totaal), 1))
  const X = (i: number) => L + (i / (n - 1 || 1)) * (W - L - R)
  const Y = (v: number) => H - B - (v / yTop) * (H - T - B)
  // stack: cash onder, dan zilver, dan goud bovenop
  const topGoud = data.map((d, i) => ({ x: X(i), y: Y(d.totaal) }))
  const topZilver = data.map((d, i) => ({ x: X(i), y: Y(d.cash + d.zilver) }))
  const topCash = data.map((d, i) => ({ x: X(i), y: Y(d.cash) }))
  const band = (top: { x: number; y: number }[], bot: { x: number; y: number }[]) =>
    top.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' ' +
    [...top].reverse().map((p, i) => `L${p.x.toFixed(1)} ${bot[bot.length - 1 - i].y.toFixed(1)}`).join(' ') + ' Z'
  const base = data.map((d, i) => ({ x: X(i), y: Y(0) }))
  const totalPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${X(i).toFixed(1)} ${Y(d.totaal).toFixed(1)}`).join(' ')
  const onMove = (e: UiMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * W
    setHover(Math.max(0, Math.min(n - 1, Math.round((x - L) / (W - L - R) * (n - 1)))))
  }
  const stap = Math.max(1, Math.ceil(n / 12))
  return <div className="relative overflow-x-auto">
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[700px]" role="img" aria-label="Waarde van cash & edelmetalen over tijd, per component gestapeld" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      {[0, 1, 2, 3, 4].map(i => { const v = (yTop * i) / 4; const y = Y(v); return <g key={i}><line x1={L} x2={W - R} y1={y} y2={y} stroke={i === 0 ? '#dde3d0' : '#edf0e7'} strokeDasharray={i === 0 ? undefined : '3 4'} /><text x={L - 8} y={y + 4} fontSize="11" fill="#7b8575" textAnchor="end">{kEur(v)}</text></g> })}
      <path d={band(topGoud, topZilver)} fill={KLEUR.goud} opacity="0.75" />
      <path d={band(topZilver, topCash)} fill={KLEUR.zilver} opacity="0.75" />
      <path d={band(topCash, base)} fill={KLEUR.cash} opacity="0.75" />
      <path d={totalPath} fill="none" stroke={KLEUR.totaal} strokeWidth="2.4" />
      {data.map((d, i) => <circle key={d.datum} cx={X(i)} cy={Y(d.totaal)} r={hover === i ? 5 : 0} fill={KLEUR.totaal}><title>{`${d.datum}: totaal ${euro(d.totaal)} (goud ${euro(d.goud)}, zilver ${euro(d.zilver)}, cash ${euro(d.cash)})`}</title></circle>)}
      {hover !== null && <line x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} stroke="#9fb08a" strokeDasharray="3 3" />}
      {data.map((d, i) => i % stap === 0 || i === n - 1 ? <text key={d.datum} x={X(i)} y={H - 8} fontSize="11" fill="#7b8575" textAnchor="middle">{fmtDatumKort(d.datum)}</text> : null)}
    </svg>
    {hover !== null && data[hover] && <div className="pointer-events-none absolute z-10 rounded-lg border border-[#d8dfc9] bg-white/95 px-3 py-2 text-center shadow-md" style={{ left: `${(X(hover) / W) * 100}%`, top: `${(Y(data[hover].totaal) / H) * 100}%`, transform: 'translate(-50%, calc(-100% - 12px))' }}>
      <div className="whitespace-nowrap text-[13px] font-semibold text-[#2f4d40]">{euro(data[hover].totaal)} <span className="text-[11px] font-normal text-[#6d7a63]">{fmtDatumKort(data[hover].datum)}</span></div>
      <div className="whitespace-nowrap text-[11px] text-[#6d7a63]">goud {euro(data[hover].goud)} · zilver {euro(data[hover].zilver)} · cash {euro(data[hover].cash)}</div>
    </div>}
  </div>
}

function SeriePanel({ id, titel, sub, kleur, data, yFmt, header, open, setOpen }: {
  id: string; titel: string; sub: string; kleur: string; data: { datum: string; slot: number }[]; yFmt: (v: number) => string; header: string; open: boolean; setOpen: (id: string, v: boolean) => void
}) {
  return <section className={`${panel} p-6`}>
    <button type="button" onClick={() => setOpen(id, !open)} aria-expanded={open} className="flex min-h-11 w-full items-center gap-3 text-left">
      <Icon name={open ? 'down' : 'right'} size={14} />
      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: kleur }} />
      <h3 className="font-semibold">{titel}</h3>
      <span className="ml-auto shrink-0 text-sm font-semibold tabular-nums">{header}</span>
      <Spark punten={data.slice(-60).map(d => d.slot)} kleur={kleur} />
    </button>
    <p className="mt-1 text-[12px] leading-relaxed text-[#77836b]">{sub}</p>
    {open && data.length >= 2 && <div className="mt-4"><SerieChart titel={titel} data={data} kleur={kleur} yFmt={yFmt} /></div>}
    {open && data.length < 2 && <p className="mt-4 py-4 text-sm text-[#77836b]">Serie wordt geladen…</p>}
  </section>
}

function PositieInput({ label, unit, icon, value, onChange }: { label: string; unit: string; icon: string; value: string; onChange: (v: string) => void }) {
  return <label className="block rounded-xl border border-[#e6eadb] bg-[#f8faf3] p-4">
    <span className="flex items-center gap-2 text-[12px] font-medium text-[#6e7a63]"><Icon name={icon} size={16} />{label}</span>
    <span className="mt-1 flex items-baseline gap-2">
      <input inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} aria-label={label} className="min-h-11 w-full bg-transparent text-[26px] font-semibold tracking-tight outline-none" />
      <span className="shrink-0 text-sm text-[#77836b]">{unit}</span>
    </span>
  </label>
}

export default function CashEdelmetalenPage() {
  const [bron, setBron] = useState<BronData | null>(null)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [goudIn, setGoudIn] = useState('')
  const [zilverIn, setZilverIn] = useState('')
  const [cashIn, setCashIn] = useState('')
  const [series, setSeries] = useState<Record<string, SerieState>>({})
  const [lastRefresh, setLastRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [range, setRange] = useState('1J')
  const [valWeergave, setValWeergave] = useState<'EUR' | 'USD'>('EUR')
  const [open, setOpen] = useState<Record<string, boolean>>({ goud: true, zilver: true, eurusd: false, waarde: true })

  useEffect(() => {
    let ov: Posities | null = null
    try { ov = JSON.parse(localStorage.getItem(CASH_EDELMETALEN_LS_KEY) || 'null') } catch { ov = null }
    if (ov && typeof ov.goud_oz === 'number') {
      setSavedAt(ov.savedAt ?? null)
      setGoudIn(String(ov.goud_oz)); setZilverIn(String(ov.zilver_oz)); setCashIn(String(ov.cash_eur))
    }
    fetch('/data/edelmetalen.json').then(r => r.json()).then((b: BronData) => {
      setBron(b)
      if (!ov) {
        setGoudIn(b.goud_oz != null ? String(b.goud_oz) : '')
        setZilverIn(b.zilver_oz != null ? String(b.zilver_oz) : '')
        setCashIn(b.cash_eur != null ? String(b.cash_eur) : '')
      }
    }).catch(() => setBron(null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pos: Posities = useMemo(() => ({ goud_oz: parseNr(goudIn), zilver_oz: parseNr(zilverIn), cash_eur: parseNr(cashIn) }), [goudIn, zilverIn, cashIn])

  function onChangePos(field: 'goud_oz' | 'zilver_oz' | 'cash_eur', setter: (v: string) => void, raw: string) {
    setter(raw)
    const next: Posities = { ...pos, [field]: parseNr(raw), savedAt: Date.now() }
    setSavedAt(next.savedAt ?? null)
    try { localStorage.setItem(CASH_EDELMETALEN_LS_KEY, JSON.stringify(next)) } catch { /* private mode */ }
  }
  function resetNaarBron() {
    try { localStorage.removeItem(CASH_EDELMETALEN_LS_KEY) } catch { /* */ }
    setSavedAt(null)
    setGoudIn(bron?.goud_oz != null ? String(bron.goud_oz) : '')
    setZilverIn(bron?.zilver_oz != null ? String(bron.zilver_oz) : '')
    setCashIn(bron?.cash_eur != null ? String(bron.cash_eur) : '')
  }

  async function laadSeries(force: boolean) {
    if (force) {
      const check = kanHandmatigVerversen(lastRefresh)
      if (!check.ok) { setErr(`Te veel requests: verversen mag maximaal 1× per 60 seconden. Volgende poging over ${check.wachtSec} s.`); return }
    }
    setBusy(true); setErr('')
    for (const s of SERIES) {
      try {
        const k = await fetchMarktSerie(s, force)
        setSeries(prev => ({ ...prev, [s.id]: k }))
      } catch (e) {
        setSeries(prev => ({ ...prev, [s.id]: { error: (e as Error).message } }))
      }
    }
    setLastRefresh(Date.now())
    setBusy(false)
  }
  useEffect(() => { void laadSeries(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // merge de drie dagseries met forward-fill tot één tijdlijn; waarde per component in EUR
  const dagen = useMemo<DagRow[] | null>(() => {
    const g = series.gold, z = series.zilver, f = series.eurusd
    if (!g || !z || !f || !('geschiedenis' in g) || !('geschiedenis' in z) || !('geschiedenis' in f)) return null
    const mapG = new Map(g.geschiedenis.map(p => [p.datum, p.slot]))
    const mapZ = new Map(z.geschiedenis.map(p => [p.datum, p.slot]))
    const mapF = new Map(f.geschiedenis.map(p => [p.datum, p.slot]))
    const dates = [...new Set([...mapG.keys(), ...mapZ.keys(), ...mapF.keys()])].sort()
    let lg = 0, lz = 0, lf = 1
    return dates.map(d => {
      if (mapG.has(d)) lg = mapG.get(d)!
      if (mapZ.has(d)) lz = mapZ.get(d)!
      if (mapF.has(d)) lf = mapF.get(d)!
      const goud = pos.goud_oz * lg / lf
      const zilver = pos.zilver_oz * lz / lf
      return { datum: d, goudUsd: lg, zilverUsd: lz, fx: lf, goud, zilver, cash: pos.cash_eur, totaal: goud + zilver + pos.cash_eur }
    })
  }, [series, pos])

  const slice = useMemo(() => {
    if (!dagen || !dagen.length) return [] as DagRow[]
    const days = RANGES[range]
    const last = dagen[dagen.length - 1].datum
    const cutoff = new Date(last + 'T00:00:00Z')
    cutoff.setUTCDate(cutoff.getUTCDate() - days)
    const cs = cutoff.toISOString().slice(0, 10)
    const s = dagen.filter(d => d.datum >= cs)
    return s.length >= 2 ? s : dagen
  }, [dagen, range])

  const goudData = useMemo(() => slice.map(d => ({ datum: d.datum, slot: valWeergave === 'EUR' ? d.goudUsd / d.fx : d.goudUsd })), [slice, valWeergave])
  const zilverData = useMemo(() => slice.map(d => ({ datum: d.datum, slot: valWeergave === 'EUR' ? d.zilverUsd / d.fx : d.zilverUsd })), [slice, valWeergave])
  const fxData = useMemo(() => slice.map(d => ({ datum: d.datum, slot: d.fx })), [slice])
  const metalY = valWeergave === 'EUR' ? (v: number) => `€ ${v.toFixed(0)}` : (v: number) => `$ ${v.toFixed(2)}`
  const fxY = (v: number) => v.toFixed(4)

  const laatste = slice[slice.length - 1]
  const eerste = slice[0]
  const dPct = (nu: number, was: number) => was !== 0 ? pctStr((nu / was - 1) * 100) : '—'
  const goldSerie = series.gold, zilverSerie = series.zilver
  const goldKoers = goldSerie && 'koers' in goldSerie ? goldSerie.koers : null
  const zilverKoers = zilverSerie && 'koers' in zilverSerie ? zilverSerie.koers : null

  const kpis = [
    { label: 'Goud', icon: 'diamond', kleur: KLEUR.goud, value: euro(laatste ? laatste.goud : 0), note: `${pos.goud_oz.toLocaleString('nl-NL')} oz × ${goldKoers != null ? `$${goldKoers.toFixed(2)}` : '…'}/oz · ${laatste ? `$${(laatste.goudUsd / laatste.fx).toFixed(0)}/oz in EUR` : ''}`, change: eerste && laatste ? dPct(laatste.goud, eerste.goud) : '—', spark: slice.map(d => d.goud) },
    { label: 'Zilver', icon: 'diamond', kleur: KLEUR.zilver, value: euro(laatste ? laatste.zilver : 0), note: `${pos.zilver_oz.toLocaleString('nl-NL')} oz × ${zilverKoers != null ? `$${zilverKoers.toFixed(2)}` : '…'}/oz · ${laatste ? `$${(laatste.zilverUsd / laatste.fx).toFixed(2)}/oz in EUR` : ''}`, change: eerste && laatste ? dPct(laatste.zilver, eerste.zilver) : '—', spark: slice.map(d => d.zilver) },
    { label: 'Cash', icon: 'wallet', kleur: KLEUR.cash, value: euro(pos.cash_eur), note: 'contant (EUR)', change: '—', spark: slice.map(d => d.cash) },
    { label: 'Totaal potje', icon: 'chart', kleur: KLEUR.totaal, value: euro(laatste ? laatste.totaal : pos.cash_eur), note: `doel 6% van vermogen · ${laatste ? `EUR/USD ${laatste.fx.toFixed(4)}` : ''}`, change: eerste && laatste ? dPct(laatste.totaal, eerste.totaal) : '—', spark: slice.map(d => d.totaal) },
  ]

  return <div>
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 className="font-serif text-2xl">Cash &amp; edelmetalen</h2>
        <p className="mt-1 max-w-3xl text-sm text-[#73806c]">Fysiek goud, zilver en contant — buiten het banksysteem. Posities stel je hieronder in; marktdata (goud/zilver in USD per oz, EUR/USD) komt live via Yahoo Finance met Stooq als fallback. Waarden worden in EUR berekend via de EUR/USD-reeks.</p>
      </div>
      <button onClick={() => void laadSeries(true)} disabled={busy} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#c9d4b8] bg-white px-4 text-sm font-medium hover:bg-[#eef2e6] disabled:opacity-50"><Icon name="refresh" size={16} />{busy ? 'Marktdata laden…' : 'Ververs marktdata'}</button>
    </div>
    {err && <div role="alert" className="mb-4 rounded-lg border border-[#e3c2b8] bg-[#faeee7] px-4 py-2.5 text-sm font-medium text-[#8a4a2d]">{err}</div>}

    <section className={`${panel} mb-6 p-6`} aria-label="Jouw posities">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Jouw posities</h3>
          <p className="mt-1 text-[12px] text-[#77836b]">{savedAt ? <>Lokaal aangepast — opgeslagen in localStorage om {new Date(savedAt).toLocaleTimeString('nl-NL')} (overleeft verversen; wis site-data wist het).</> : <>Waarden uit bron: <code>cash.txt</code>{bron?.gegenereerd ? ` (export {bron.gegenereerd})` : ''}.</>}</p>
        </div>
        {savedAt && <button onClick={resetNaarBron} className="min-h-9 rounded-lg border border-[#ccd6bd] bg-white px-3 text-[13px] font-medium hover:bg-[#eef2e6]">Reset naar bronwaarden</button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <PositieInput label="Goud" unit="oz (troy)" icon="diamond" value={goudIn} onChange={v => onChangePos('goud_oz', setGoudIn, v)} />
        <PositieInput label="Zilver" unit="oz (troy)" icon="diamond" value={zilverIn} onChange={v => onChangePos('zilver_oz', setZilverIn, v)} />
        <PositieInput label="Cash" unit="EUR" icon="wallet" value={cashIn} onChange={v => onChangePos('cash_eur', setCashIn, v)} />
      </div>
      {bron?.notities && bron.notities.length > 0 && <p className="mt-3 text-[11px] text-[#8a9179]">Bronnotities: {bron.notities.join(' · ')}</p>}
    </section>

    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {kpis.map(k => <section key={k.label} className={`${panel} p-5`}>
        <div className="flex items-center justify-between text-sm text-[#6e7967]"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: k.kleur }} />{k.label}</span><Icon name={k.icon} size={17} /></div>
        <div className="mt-4 flex items-end justify-between gap-2"><strong className="text-[26px] font-medium tracking-tight">{k.value}</strong>{k.spark.length > 1 && <Spark punten={k.spark} kleur={k.kleur} />}</div>
        <div className="mt-3 text-[12px]"><span className={`mr-2 rounded px-1.5 py-1 font-medium ${k.change !== '—' && parseFloat(k.change) >= 0 ? 'bg-[#edf3e7] text-[#526d3d]' : k.change !== '—' ? 'bg-[#faeee7] text-[#8a4a2d]' : 'bg-[#f1f3ec] text-[#8a947f]'}`}>{k.change !== '—' ? `↗ ${k.change}` : '—'}</span><span className="text-[#73806b]">{k.note}</span></div>
      </section>)}
    </div>

    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="flex rounded-lg bg-[#f2f4ed] p-1">{Object.keys(RANGES).map(r => <button key={r} onClick={() => setRange(r)} aria-pressed={range === r} className={`min-h-9 min-w-10 rounded-md px-2.5 text-[12px] ${range === r ? 'bg-white font-semibold shadow-sm' : 'text-[#75816e]'}`}>{r}</button>)}</div>
      <div className="flex rounded-lg bg-[#f2f4ed] p-1" role="group" aria-label="Valuta van de metaalgrafieken">
        {(['EUR', 'USD'] as const).map(v => <button key={v} onClick={() => setValWeergave(v)} aria-pressed={valWeergave === v} className={`min-h-9 min-w-12 rounded-md px-2.5 text-[12px] ${valWeergave === v ? 'bg-white font-semibold shadow-sm' : 'text-[#75816e]'}`}>{v}</button>)}
      </div>
      <span className="text-[12px] text-[#8a9179]">Metaalgrafieken in {valWeergave === 'EUR' ? 'EUR (via EUR/USD-reeks)' : 'USD'} · periode {range} · {slice.length > 0 ? `${fmtDatumKort(slice[0].datum)} t/m ${fmtDatumKort(slice[slice.length - 1].datum)}` : 'laden…'}</span>
    </div>

    <div className="mb-6 grid gap-6 xl:grid-cols-2">
      <SeriePanel id="goud" titel="Goud" sub={`XAU/USD ${goldKoers != null ? `nu $${goldKoers.toFixed(2)}/oz` : 'laden…'} — klik om de grafiek te {open.goud ? 'sluiten' : 'openen'}`} kleur={KLEUR.goud} data={goudData} yFmt={metalY} open={open.goud ?? true} setOpen={(id, v) => setOpen(o => ({ ...o, [id]: v }))} header={goudData.length ? metalY(goudData[goudData.length - 1].slot) : '…'} />
      <SeriePanel id="zilver" titel="Zilver" sub={`XAG/USD ${zilverKoers != null ? `nu $${zilverKoers.toFixed(2)}/oz` : 'laden…'}`} kleur={KLEUR.zilver} data={zilverData} yFmt={metalY} open={open.zilver ?? true} setOpen={(id, v) => setOpen(o => ({ ...o, [id]: v }))} header={zilverData.length ? metalY(zilverData[zilverData.length - 1].slot) : '…'} />
      <SeriePanel id="eurusd" titel="EUR/USD" sub="Wisselkoers — hiermee worden de metaalprijzen (USD) naar EUR omgerekend" kleur={KLEUR.fx} data={fxData} yFmt={fxY} open={open.eurusd ?? false} setOpen={(id, v) => setOpen(o => ({ ...o, [id]: v }))} header={fxData.length ? fxY(fxData[fxData.length - 1].slot) : '…'} />
      <section className={`${panel} p-6`}>
        <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Marktdata-bron</h3></div>
        <p className="text-[12px] leading-relaxed text-[#77836b]">Yahoo Finance chart API (delayed, 5 jaar daghistory) via de lokale Vite-proxy (<code>/api/yahoo</code> — Yahoo stuurt geen CORS-headers, dus direct fetchen blokkeert de browser); EUR/USD heeft Frankfurter (ECB) als extra fallback en Stooq als laatste. Regels in deze app: automatisch max. 1 request per 2 s met 8 s timeout, dagseries gecached 24 u in localStorage, handmatig verversen max. 1× per 60 s. Bij HTTP 429 verschijnt een expliciete melding.</p>
        {Object.entries(series).filter(([, s]) => 'error' in s).map(([id, s]) => <div key={id} role="alert" className="mt-2 rounded-lg border border-[#e3c2b8] bg-[#faeee7] px-3 py-2 text-[12px] font-medium text-[#8a4a2d]">{id}: {(s as { error: string }).error}</div>)}
        {Object.values(series).some(s => 'source' in s && s.source === 'cache') && <p className="mt-2 text-[11px] text-[#8a9179]">Minstens één serie komt uit de 24-u cache ({Object.entries(series).filter(([, s]) => 'source' in s && s.source === 'cache').map(([id]) => id).join(', ')}).</p>}
      </section>
    </div>

    <section className={`${panel} mb-6 p-6`} aria-label="Waarde over tijd">
      <button type="button" onClick={() => setOpen(o => ({ ...o, waarde: !o.waarde }))} aria-expanded={open.waarde} className="flex min-h-11 w-full items-center gap-3 text-left">
        <Icon name={open.waarde ? 'down' : 'right'} size={14} />
        <h3 className="font-serif text-xl">Waarde over tijd — cumulatief</h3>
        <span className="ml-auto shrink-0 text-sm font-semibold tabular-nums">{laatste ? euro(laatste.totaal) : '…'}</span>
        {laatste && eerste && <span className={`shrink-0 rounded px-1.5 py-1 text-[11px] font-medium ${laatste.totaal >= eerste.totaal ? 'bg-[#edf3e7] text-[#526d3d]' : 'bg-[#faeee7] text-[#8a4a2d]'}`}>{dPct(laatste.totaal, eerste.totaal)}</span>}
        <Spark punten={slice.map(d => d.totaal)} kleur={KLEUR.totaal} />
      </button>
      <p className="mt-1 text-[12px] leading-relaxed text-[#77836b]">Per dag: <code>(goud oz × goud $/oz + zilver oz × zilver $/oz) ÷ EUR/USD + cash EUR</code>. Hover over de grafiek voor de per-datum breakdown. {laatste && <>Nu: <strong>{euro(laatste.totaal)}</strong> ({fmtDatumKort(laatste.datum)}) — goud {euro(laatste.goud)}, zilver {euro(laatste.zilver)}, cash {euro(laatste.cash)}.</>}</p>
      {open.waarde && slice.length >= 2 && <div className="mt-4"><StackChart data={slice} /></div>}
      {open.waarde && <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[12px] text-[#73806a]">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: KLEUR.goud }} />goud ({pos.goud_oz.toLocaleString('nl-NL')} oz)</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: KLEUR.zilver }} />zilver ({pos.zilver_oz.toLocaleString('nl-NL')} oz)</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: KLEUR.cash }} />cash ({euro(pos.cash_eur)})</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-[2.5px] w-5 rounded" style={{ background: KLEUR.totaal }} />totaal</span>
      </div>}
    </section>
  </div>
}

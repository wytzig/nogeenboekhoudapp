import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../lib/icons'
import { isGroep, positiesVan, waardeVan, type BeleggingNode, type BeleggingenData, type BedrijvenDocumenten, type PositieNode } from '../lib/beleggingen'
import { fetchKoers, fetchKerngetallen, kanHandmatigVerversen, type KoersData, type Kerngetallen } from '../lib/marktdata'

const euro = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
const pctStr = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')}%`
const fmtGroot = (n: number | null) => n === null ? '—' : n >= 1e9 ? `€ ${(n / 1e9).toFixed(2).replace('.', ',')} mld` : n >= 1e6 ? `€ ${(n / 1e6).toFixed(2).replace('.', ',')} mln` : n >= 1e3 ? `€ ${(n / 1e3).toFixed(1).replace('.', ',')}k` : euro(n)
const fmtValuta = (n: number, valuta: string) => `${valuta === '€' ? '€' : valuta} ${n.toFixed(2).replace('.', ',')}`

const KLEUREN = ['#5f7f4a', '#b18b69', '#6f8a73', '#d0bc8c', '#a1b29a', '#314f45', '#8a5a2d', '#7d9566']
const panel = 'opus-panel rounded-2xl border border-[#e5e8e1] bg-white'

const IR_URLS: Record<string, string> = {
  PNL: 'https://www.postnl.com/en/investors',
  SLIGR: 'https://www.sligrofoodgroup.nl/en/investors',
  PFE: 'https://www.pfizer.com/investors',
  FIG: 'https://investor.figma.com',
  CMPS: 'https://www.compasspathways.com/investors',
  CO2: 'https://www.sparkchange.com',
  ACB: 'https://www.auroramj.com/investors',
  CRON: 'https://www.cronosgroup.com/investors',
  CURLF: 'https://ir.curaleaf.com',
  GTBIF: 'https://www.greenthumb.com/investors',
  HITI: 'https://hightideinc.com/investors',
  OGI: 'https://www.organigram.ca/investors',
  SNDL: 'https://www.sndl.com/investors',
  TRLV: 'https://ir.trulieve.com',
  TSND: 'https://www.terrascend.com/investors',
  AVNT: 'https://avantbrands.ca/investors',
  DFTX: 'https://www.definiumrx.com/investors',
}

function Donut({ delen }: { delen: { label: string; waarde: number; kleur: string }[] }) {
  const totaal = delen.reduce((a, d) => a + d.waarde, 0) || 1
  const R = 70, r = 44, cx = 90, cy = 90
  const rad = (g: number) => (g * Math.PI) / 180
  let hoek = -90
  return <svg viewBox="0 0 180 180" className="h-44 w-44 shrink-0" role="img" aria-label="Verdeling per mandje">
    {delen.map(d => {
      const frac = d.waarde / totaal
      const a0 = hoek; const a1 = hoek + frac * 360; hoek = a1
      const groot = frac > 0.5 ? 1 : 0
      const dAttr = `M${cx + R * Math.cos(rad(a0))} ${cy + R * Math.sin(rad(a0))} A${R} ${R} 0 ${groot} 1 ${cx + R * Math.cos(rad(a1))} ${cy + R * Math.sin(rad(a1))} L${cx + r * Math.cos(rad(a1))} ${cy + r * Math.sin(rad(a1))} A${r} ${r} 0 ${groot} 0 ${cx + r * Math.cos(rad(a0))} ${cy + r * Math.sin(rad(a0))} Z`
      return <path key={d.label} d={dAttr} fill={d.kleur}><title>{`${d.label}: ${euro(d.waarde)} (${(frac * 100).toFixed(1).replace('.', ',')}%)`}</title></path>
    })}
    <text x={cx} y={cy - 3} textAnchor="middle" fontSize="12.5" fontWeight="600" fill="#2f4d40">{euro(totaal)}</text>
    <text x={cx} y={cy + 12} textAnchor="middle" fontSize="9" fill="#7b8575">totaal</text>
  </svg>
}

function Spark({ punten, width = 90, height = 28 }: { punten: { slot: number }[]; width?: number; height?: number }) {
  if (punten.length < 2) return null
  const vals = punten.map(p => p.slot)
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`).join(' ')
  const kleur = vals[vals.length - 1] >= vals[0] ? '#567642' : '#a05a2d'
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0"><polyline points={pts} fill="none" stroke={kleur} strokeWidth="1.6" /></svg>
}

function Koersgrafiek({ k }: { k: KoersData }) {
  const W = 640, H = 220, L = 52, R = 14, T = 16, B = 28
  const vals = k.geschiedenis.map(p => p.slot)
  if (vals.length < 2) return <p className="py-6 text-sm text-[#77836b]">Niet genoeg koershistory.</p>
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1
  const n = vals.length
  const X = (i: number) => L + (i / (n - 1)) * (W - L - R)
  const Y = (v: number) => H - B - ((v - min) / span) * (H - T - B)
  const path = vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ')
  const labels = [0, Math.floor(n / 2), n - 1]
  return <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Koersgrafiek ${k.symbol}`}>
    {[0, 1, 2].map(i => { const v = min + (span * i) / 2; const y = Y(v); return <g key={i}><line x1={L} x2={W - R} y1={y} y2={y} stroke="#edf0e7" strokeDasharray="3 4" /><text x={L - 6} y={y + 4} fontSize="10" fill="#7b8575" textAnchor="end">{v.toFixed(2)}</text></g> })}
    <path d={`${path} L${X(n - 1)} ${H - B} L${X(0)} ${H - B} Z`} fill="#b6c49c" opacity="0.25" />
    <path d={path} fill="none" stroke="#5f7f4a" strokeWidth="2.2" />
    {labels.map(i => <text key={i} x={X(i)} y={H - 8} fontSize="10" fill="#7b8575" textAnchor="middle">{k.geschiedenis[i].datum}</text>)}
  </svg>
}

type KoersState = KoersData | { error: string }
type KernState = Kerngetallen | { error: string }

export default function BeleggingenPage() {
  const [data, setData] = useState<BeleggingenData | null>(null)
  const [docs, setDocs] = useState<BedrijvenDocumenten | null>(null)
  const [koersen, setKoersen] = useState<Record<string, KoersState>>({})
  const [kern, setKern] = useState<Record<string, KernState>>({})
  const [lastRefresh, setLastRefresh] = useState(0)
  const [kernRefresh, setKernRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [kernBusy, setKernBusy] = useState('')
  const [err, setErr] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [geselecteerd, setGeselecteerd] = useState<PositieNode | null>(null)
  const [docViewer, setDocViewer] = useState<{ url: string; bestand: string } | null>(null)

  useEffect(() => {
    fetch('/data/beleggingen.json').then(r => r.json()).then(setData).catch(() => setData(null))
    fetch('/data/bedrijven-documenten.json').then(r => r.json()).then(setDocs).catch(() => setDocs(null))
  }, [])

  const posities = useMemo(() => (data ? positiesVan(data.boom) : []), [data])

  async function laadKoersen(force: boolean) {
    if (!data) return
    if (force) {
      const check = kanHandmatigVerversen(lastRefresh)
      if (!check.ok) { setErr(`Te veel requests: verversen mag maximaal 1× per 60 seconden. Volgende poging over ${check.wachtSec} s.`); return }
    }
    setBusy(true); setErr('')
    for (const p of positiesVan(data.boom)) {
      try {
        const k = await fetchKoers(p, force)
        setKoersen(prev => ({ ...prev, [p.isin]: k }))
      } catch (e) {
        setKoersen(prev => ({ ...prev, [p.isin]: { error: (e as Error).message } }))
      }
    }
    setLastRefresh(Date.now())
    setBusy(false)
  }

  useEffect(() => { if (data) void laadKoersen(false) }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  async function laadKerngetallen(p: PositieNode) {
    const check = kanHandmatigVerversen(kernRefresh)
    if (!check.ok) { setKern(prev => ({ ...prev, [p.isin]: { error: `Te veel requests: kerngetallen max 1× per 60 s. Nog ${check.wachtSec} s wachten.` } })); return }
    const k = koersen[p.isin]
    const symbol = k && 'symbol' in k ? k.symbol : p.yahoo[0]
    setKernBusy(p.isin)
    try {
      const kg = await fetchKerngetallen(symbol)
      setKern(prev => ({ ...prev, [p.isin]: kg }))
      setKernRefresh(Date.now())
    } catch (e) {
      setKern(prev => ({ ...prev, [p.isin]: { error: (e as Error).message } }))
    }
    setKernBusy('')
  }

  if (!data) {
    return <section className={`${panel} p-6`}><h2 className="font-serif text-2xl">Growth engine — Beleggingen</h2><p className="mt-3 text-sm text-[#77836b]">Beleggingen-data wordt geladen… Als dit leeg blijft: run <code>python tools/parseer_trading212.py</code> en aansluitend <code>python tools/exporteer_data_naar_app.py</code>.</p></section>
  }

  const groepen = data.boom.children.filter(isGroep)
  const donutDelen = groepen.map((g, i) => ({ label: g.naam, waarde: waardeVan(g), kleur: KLEUREN[i % KLEUREN.length] }))
  const acc = data.account
  const kpis = [
    { label: 'Account value (T212)', value: euro(acc.account_value_eur ?? data.totaalPositiesEur), note: `account ${acc.id ?? '—'} · bron: activity statement` },
    { label: 'Posities (open)', value: euro(data.totaalPositiesEur), note: `${posities.length} posities in ${groepen.length} mandjes` },
    { label: 'Open return', value: euro(acc.open_return_eur ?? 0), note: acc.open_return_change_eur !== undefined ? `verandering ${euro(acc.open_return_change_eur)}` : '' },
    { label: 'Dividenden 2026', value: euro(acc.dividends_eur ?? 0), note: `${Object.keys(data.dividendenPerInstrument ?? {}).length} instrumenten` },
    { label: 'Cash bij T212', value: euro(data.cash.eur_settled_cash ?? data.cash.eur_cash ?? 0), note: `${data.cash.qmmf?.length ?? 0} geldmarktfondsen` },
  ]

  return <div>
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 className="font-serif text-2xl">Growth engine — Beleggingen</h2>
        <p className="mt-1 text-sm text-[#73806c]">Trading 212 Invest · echte posities uit je activity statement ({data.bron}, gegenereerd {data.gegenereerd}). Groepen zijn mandjes (composite); klik een mandje open voor de individuele bedrijven.</p>
      </div>
      <button onClick={() => void laadKoersen(true)} disabled={busy} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#c9d4b8] bg-white px-4 text-sm font-medium hover:bg-[#eef2e6] disabled:opacity-50"><Icon name="refresh" size={16} />{busy ? 'Koersen laden…' : 'Ververs koersen'}</button>
    </div>
    {err && <div role="alert" className="mb-4 rounded-lg border border-[#e3c2b8] bg-[#faeee7] px-4 py-2.5 text-sm font-medium text-[#8a4a2d]">{err}</div>}
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{kpis.map(k => <section key={k.label} className={`${panel} p-5`}><div className="text-sm text-[#6e7967]">{k.label}</div><div className="mt-3 text-[24px] font-medium tracking-tight">{k.value}</div><div className="mt-2 text-[12px] text-[#73806b]">{k.note}</div></section>)}</div>
    <p className="mb-6 rounded-xl border border-[#e6ead9] bg-[#f4f7ee] px-4 py-3 text-[13px] leading-relaxed text-[#5f6d55]"><strong>Manifest-regel:</strong> growth engine maximaal 5% van het totaal vermogen. De % check tonen we zodra alle potjes geladen zijn — nu zie je hier alleen de absolute waarde. <strong>Koersdata:</strong> Yahoo Finance (delayed) via de lokale Vite-proxy <code>/api/yahoo</code> (Yahoo stuurt geen CORS-headers, direct fetchen blokkeert de browser), Stooq als fallback. Regels in deze app: automatisch max. 1 request per 2 s met 8 s timeout, handmatig verversen max. 1× per 60 s, koerscache 15 min, kerngetallen-cache 24 u. Bij HTTP 429/401 verschijnt een expliciete foutmelding.</p>
    <div className="mb-6 grid gap-6 xl:grid-cols-[1fr_1.7fr]">
      <section className={`${panel} p-6`}>
        <h3 className="font-semibold">Verdeling per mandje</h3>
        <p className="mt-1 text-[12px] text-[#73806b]">Elke taartpunt is een groep (bijv. Cannabis); klik in de legenda om het mandje open te klappen.</p>
        <div className="mt-4 flex items-center gap-5">
          <Donut delen={donutDelen} />
          <div className="min-w-0 flex-1 space-y-1.5">{donutDelen.map(d => <button key={d.label} onClick={() => setOpen(o => ({ ...o, ['sector-' + d.label.toLowerCase().replace(' ', '-').replace('&', 'en')]: !(o['sector-' + d.label.toLowerCase().replace(' ', '-').replace('&', 'en')] ?? true) }))} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-[#f2f4ed]"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.kleur }} /><span className="flex-1 truncate font-medium">{d.label}</span><span className="text-[#6d7a63]">{euro(d.waarde)}</span><span className="w-12 text-right text-[11px] text-[#8a947f]">{((d.waarde / (data.totaalPositiesEur || 1)) * 100).toFixed(0)}%</span></button>)}</div>
        </div>
      </section>
      <section className={`${panel} p-6`}>
        <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Posities (composite boom)</h3><span className="text-[12px] text-[#8a947f]">{posities.length} bedrijven · totaal {euro(data.totaalPositiesEur)}</span></div>
        <div>{data.boom.children.map(node => <NodeView key={node.id} node={node} diepte={0} koersen={koersen} open={open} setOpen={setOpen} onSelect={setGeselecteerd} />)}</div>
      </section>
    </div>
    {geselecteerd && <CompanyModal p={geselecteerd} koers={koersen[geselecteerd.isin]} kern={kern[geselecteerd.isin]} kernBusy={kernBusy === geselecteerd.isin} onKernLaad={laadKerngetallen} docs={(docs?.documenten ?? []).filter(d => d.ticker === geselecteerd.ticker.toUpperCase())} irUrl={IR_URLS[geselecteerd.ticker]} onClose={() => setGeselecteerd(null)} onBekijkDoc={setDocViewer} />}
    {docViewer && <DocViewer doc={docViewer} onClose={() => setDocViewer(null)} />}
  </div>
}

function NodeView({ node, diepte, koersen, open, setOpen, onSelect }: { node: BeleggingNode; diepte: number; koersen: Record<string, KoersState>; open: Record<string, boolean>; setOpen: (o: Record<string, boolean>) => void; onSelect: (p: PositieNode) => void }) {
  if (isGroep(node)) {
    const isOpen = open[node.id] ?? true
    return <div className={diepte > 0 ? 'ml-3 border-l border-[#e8ebdf] pl-3' : ''}>
      <button onClick={() => setOpen({ ...open, [node.id]: !isOpen })} className="flex min-h-11 w-full items-center gap-2 text-left" aria-expanded={isOpen}>
        <Icon name={isOpen ? 'down' : 'right'} size={14} />
        <span className="text-sm font-semibold">{node.naam}</span>
        <span className="text-[11px] text-[#8a947f]">{node.children.length} {node.children.length === 1 ? 'positie' : 'posities'}</span>
        <span className="ml-auto text-sm font-semibold">{euro(waardeVan(node))}</span>
      </button>
      {isOpen && node.children.map(c => <NodeView key={c.id} node={c} diepte={diepte + 1} koersen={koersen} open={open} setOpen={setOpen} onSelect={onSelect} />)}
    </div>
  }
  const p = node
  const ks = koersen[p.isin]
  const k = ks && 'koers' in ks ? ks : null
  const liveWaarde = k ? p.quantity * k.koers * (k.valuta === 'EUR' ? 1 : p.fx) : null
  const rendPct = p.waardeEur > 0 && p.avgPrice > 0 ? (p.price / p.avgPrice - 1) * 100 : null
  return <button onClick={() => onSelect(p)} className="flex w-full items-center gap-3 border-t border-[#eef1e7] py-3 text-left last:border-b hover:bg-[#f6f8f1]">
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-medium">{p.naam} <span className="ml-1 text-[11px] font-normal text-[#8a947f]">{p.ticker} · {p.sector}</span></p>
      <p className="mt-0.5 text-[11px] text-[#8a947f]">{p.quantity.toFixed(4).replace('.', ',')} stuks · avg {fmtValuta(p.avgPrice, p.instrumentValuta)} → prijs {fmtValuta(p.price, p.instrumentValuta)}</p>
    </div>
    <div className="hidden text-right sm:block">
      <p className="text-sm font-semibold">{euro(p.waardeEur)}</p>
      {liveWaarde !== null && <p className="text-[11px] text-[#6d7a63]">live {euro(liveWaarde)}</p>}
    </div>
    <span className={`hidden rounded px-1.5 py-0.5 text-[11px] font-medium md:inline ${rendPct !== null && rendPct >= 0 ? 'bg-[#edf3e7] text-[#526d3d]' : 'bg-[#faeee7] text-[#8a4a2d]'}`}>{rendPct === null ? '—' : pctStr(rendPct)}</span>
    {k && <Spark punten={k.geschiedenis.slice(-60)} />}
    <Icon name="arrow" size={15} />
  </button>
}

function CompanyModal({ p, koers, kern, kernBusy, onKernLaad, docs, irUrl, onClose, onBekijkDoc }: { p: PositieNode; koers: KoersState | undefined; kern: KernState | undefined; kernBusy: boolean; onKernLaad: (p: PositieNode) => void; docs: BedrijvenDocumenten['documenten']; irUrl?: string; onClose: () => void; onBekijkDoc: (d: { url: string; bestand: string }) => void }) {
  const k = koers && 'koers' in koers ? koers : null
  const kg = kern && 'pe' in kern ? kern : null
  const kernErr = kern && 'error' in kern ? kern.error : null
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251b]/40 p-5" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-label={p.naam} className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[#fbfcf8] p-7 shadow-xl" onClick={e => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-4">
        <div><h2 className="font-serif text-2xl">{k?.naam ?? p.naam}</h2><p className="mt-1 text-[13px] text-[#77836b]">{p.ticker} · ISIN {p.isin} · {p.sector}</p></div>
        <button autoFocus aria-label="Sluiten" onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center"><Icon name="close" /></button>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#e6eadb] bg-[#f8faf3] p-4"><p className="text-[12px] text-[#6e7a63]">Positie (T212)</p><p className="mt-1 text-lg font-semibold">{euro(p.waardeEur)}</p><p className="text-[11px] text-[#8a947f]">{p.quantity.toFixed(4).replace('.', ',')} × {fmtValuta(p.price, p.instrumentValuta)} (avg {fmtValuta(p.avgPrice, p.instrumentValuta)})</p></div>
        <div className="rounded-xl border border-[#e6eadb] bg-[#f8faf3] p-4"><p className="text-[12px] text-[#6e7a63]">Koers (live, {k?.symbol ?? '—'})</p><p className="mt-1 text-lg font-semibold">{k ? `${k.koers.toFixed(2).replace('.', ',')} ${k.valuta}` : 'n.t.b.'}</p><p className={`text-[11px] ${k?.changePct !== null && k?.changePct !== undefined && k.changePct >= 0 ? 'text-[#526d3d]' : 'text-[#8a4a2d]'}`}>{k?.changePct != null ? `${pctStr(k.changePct)} vandaag` : ''}{k ? ` · cache ${new Date(k.lastFetch).toLocaleTimeString('nl-NL')}` : ''}</p>{koers && 'error' in koers && <p className="mt-1 text-[11px] text-[#8a4a2d]">{koers.error}</p>}</div>
        <div className="rounded-xl border border-[#e6eadb] bg-[#f8faf3] p-4"><p className="text-[12px] text-[#6e7a63]">Dividenden 2026 (T212)</p><p className="mt-1 text-lg font-semibold">{euro(p.dividendenEur)}</p><p className="text-[11px] text-[#8a947f]">uit activity statement</p></div>
      </div>
      {k && <div className="mt-5 rounded-xl border border-[#e6eadb] p-4"><h3 className="text-sm font-semibold">Koersverloop (laatste jaar)</h3><div className="mt-2"><Koersgrafiek k={k} /></div></div>}
      <div className="mt-5 rounded-xl border border-[#e6eadb] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">Kerngetallen (schuld, cash, revenue, winst, P/E)</h3><button onClick={() => onKernLaad(p)} disabled={kernBusy} className="flex min-h-9 items-center gap-2 rounded-lg border border-[#c9d4b8] bg-white px-3 text-[13px] font-medium hover:bg-[#eef2e6] disabled:opacity-50"><Icon name="refresh" size={15} />{kernBusy ? 'Laden…' : 'Laad kerngetallen'}</button></div>
        <p className="mt-1 text-[11px] text-[#8a947f]">Bron: Yahoo quoteSummary (gratis, best-effort; kan HTTP 401/429 geven) · cache 24 u · max 1× per 60 s handmatig.</p>
        {kernErr && <div role="alert" className="mt-2 rounded-lg border border-[#e3c2b8] bg-[#faeee7] px-3 py-2 text-[12px] font-medium text-[#8a4a2d]">{kernErr}</div>}
        {kg && <div className="mt-3 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
          {[['P/E', kg.pe?.toFixed(1).replace('.', ',') ?? '—'], ['P/B', kg.pb?.toFixed(2).replace('.', ',') ?? '—'], ['Schuldpositie', fmtGroot(kg.schuld)], ['Cashpositie', fmtGroot(kg.cash)], ['Revenue', fmtGroot(kg.revenue)], ['Winstmarge', kg.winstmarge != null ? pctStr(kg.winstmarge * 100) : '—'], ['Dividend yield', kg.dividendYield != null ? pctStr(kg.dividendYield * 100) : '—'], ['Marktkap', fmtGroot(kg.marktkapitalisatie)]].map(([l, v]) => <div key={l} className="rounded-lg bg-[#f8faf3] px-3 py-2"><p className="text-[11px] text-[#8a947f]">{l}</p><p className="font-semibold">{v}</p></div>)}
        </div>}
      </div>
      <div className="mt-5 rounded-xl border border-[#e6eadb] p-4">
        <h3 className="text-sm font-semibold">Fetch company results — financiële documenten</h3>
        <p className="mt-1 text-[12px] leading-relaxed text-[#77836b]">Documenten komen uit de lokale datalaag: plaats PDF's in <code>jaar-2026/01-bronnen/bedrijven/{p.ticker}/</code> en run <code>python tools/exporteer_data_naar_app.py</code>. Je kunt ze hier direct inzien (PDF-viewer) of downloaden naar je computer.</p>
        {irUrl && <a href={irUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#c9d4b8] bg-white px-3 text-[13px] font-medium hover:bg-[#eef2e6]">Open IR-pagina van {p.ticker} <Icon name="arrow" size={14} /></a>}
        {docs.length === 0 && <div className="mt-3 rounded-lg border border-dashed border-[#c9d4bd] bg-[#f6f8f1] p-4 text-[13px] text-[#66745b]"><strong>Nog geen documenten voor {p.ticker}.</strong> Download het jaarrapport / results-bestand van de IR-pagina hierboven en sla het op in <code>01-bronnen/bedrijven/{p.ticker}/</code>.</div>}
        {docs.map(d => <div key={d.url} className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-[#edf0e7] px-3 py-2.5 text-[13px]">
          <Icon name="file" size={17} />
          <div className="min-w-0 flex-1"><p className="truncate font-medium">{d.bestand}</p><p className="text-[11px] text-[#8a947f]">{d.path} · {(d.size / 1024).toFixed(0)} kB</p></div>
          <button onClick={() => onBekijkDoc({ url: d.url, bestand: d.bestand })} className="min-h-9 rounded-lg border border-[#c9d4b8] bg-white px-3 text-[12px] font-medium hover:bg-[#eef2e6]">Bekijk in app</button>
          <a href={d.url} download={d.bestand} className="flex min-h-9 items-center gap-1.5 rounded-lg bg-[#304e3e] px-3 text-[12px] font-medium text-white hover:bg-[#213c2d]"><Icon name="download" size={14} />Download</a>
        </div>)}
      </div>
    </section>
  </div>
}

function DocViewer({ doc, onClose }: { doc: { url: string; bestand: string }; onClose: () => void }) {
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#17251b]/50 p-5" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-label={doc.bestand} className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl bg-[#fbfcf8] p-5 shadow-xl" onClick={e => e.stopPropagation()}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="truncate font-serif text-xl">{doc.bestand}</h2>
        <div className="flex items-center gap-2">
          <a href={doc.url} download={doc.bestand} className="flex min-h-9 items-center gap-2 rounded-lg bg-[#304e3e] px-3 text-[13px] font-medium text-white hover:bg-[#213c2d]"><Icon name="download" size={15} />Download</a>
          <button aria-label="Sluit documentviewer" onClick={onClose} className="flex h-11 w-11 items-center justify-center"><Icon name="close" /></button>
        </div>
      </div>
      <iframe src={doc.url} title={doc.bestand} className="min-h-[70vh] w-full flex-1 rounded-xl border border-[#dfe5d6] bg-white" />
    </section>
  </div>
}

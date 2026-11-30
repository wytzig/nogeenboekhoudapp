// Marktdata-service: koersen (Yahoo Finance chart API, gratis, delayed) met
// Stooq als fallback, en kerngetallen via Yahoo quoteSummary (best-effort).
// Duidelijke rate-limit-regels aan de client-kant, zie constanten hieronder.
import type { PositieNode } from './beleggingen'

export type Koerspunt = { datum: string; slot: number }
export type KoersData = {
  symbol: string
  naam: string
  valuta: string
  koers: number
  vorigeSlot: number | null
  changePct: number | null
  geschiedenis: Koerspunt[]
  lastFetch: number
  source: 'live' | 'cache'
}
export type Kerngetallen = {
  symbol: string
  pe: number | null
  pb: number | null
  schuld: number | null
  cash: number | null
  revenue: number | null
  winstmarge: number | null
  dividendYield: number | null
  marktkapitalisatie: number | null
  lastFetch: number
}

// Hoe vaak mag je fetchen? (expliciet, net als bij CBS)
export const KOERS_TTL_MS = 15 * 60_000 // koerscache: 15 minuten
export const KERN_TTL_MS = 24 * 60 * 60_000 // kerngetallen-cache: 24 uur
export const SERIE_TTL_MS = 24 * 60 * 60_000 // dagseries (edelmetalen/FX): cache 24 uur — dagdata verandert 1x per dag
export const REFRESH_MIN_MS = 60_000 // handmatig verversen: max 1x per 60 seconden
export const MIN_REQUEST_INTERVAL_MS = 2_000 // tussen losse API-requests: min 2 seconden

let lastRequest = 0
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function throttledFetch(url: string): Promise<Response> {
  const wait = MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequest)
  if (wait > 0) await sleep(wait)
  lastRequest = Date.now()
  const res = await fetch(url)
  if (res.status === 429) {
    throw new Error('HTTP 429 (Too Many Requests): de marktdata-API rate-limit is bereikt. Wacht minstens 1 minuut en probeer het opnieuw.')
  }
  return res
}

function lsGet(key: string): any {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
function lsSet(key: string, val: unknown) {
  try { localStorage.setItem(key, JSON.stringify(val)) } catch { /* private mode */ }
}

export function leesKoersCache(symbol: string): KoersData | null {
  const c = lsGet(`koers-${symbol}`)
  if (c && c.koers && Date.now() - c.lastFetch < KOERS_TTL_MS) return { ...c, source: 'cache' }
  return null
}
export function leesKernCache(symbol: string): Kerngetallen | null {
  const c = lsGet(`kern-${symbol}`)
  if (c && c.lastFetch && Date.now() - c.lastFetch < KERN_TTL_MS) return c
  return null
}

export function kanHandmatigVerversen(lastRefresh: number): { ok: boolean; wachtSec: number } {
  if (!lastRefresh) return { ok: true, wachtSec: 0 }
  const verstreken = Date.now() - lastRefresh
  if (verstreken < REFRESH_MIN_MS) return { ok: false, wachtSec: Math.ceil((REFRESH_MIN_MS - verstreken) / 1000) }
  return { ok: true, wachtSec: 0 }
}

/** Haal de koers op voor een positie: probeer de Yahoo-kandidaatsymbolen 1 voor 1, dan Stooq. */
export async function fetchKoers(p: PositieNode, force = false): Promise<KoersData> {
  const errors: string[] = []
  for (const sym of p.yahoo) {
    if (!force) {
      const cached = leesKoersCache(sym)
      if (cached) return cached
    }
    try {
      const res = await throttledFetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1y&interval=1d`)
      if (!res.ok) { errors.push(`${sym}: HTTP ${res.status}`); continue }
      const j = await res.json()
      const result = j?.chart?.result?.[0]
      if (!result) { errors.push(`${sym}: leeg antwoord`); continue }
      const meta = result.meta || {}
      const ts: number[] = result.timestamp || []
      const closes: (number | null)[] = result.indicators?.quote?.[0]?.close || []
      const geschiedenis: Koerspunt[] = ts
        .map((t, i) => ({ datum: new Date(t * 1000).toISOString().slice(0, 10), slot: closes[i] ?? 0 }))
        .filter(pt => pt.slot > 0)
      const koers: number | undefined = meta.regularMarketPrice ?? (geschiedenis.length ? geschiedenis[geschiedenis.length - 1].slot : undefined)
      if (koers === undefined || isNaN(koers)) { errors.push(`${sym}: geen koers in meta`); continue }
      const vorige: number | null = meta.previousClose ?? (geschiedenis.length > 1 ? geschiedenis[geschiedenis.length - 2].slot : null)
      const data: KoersData = {
        symbol: sym,
        naam: meta.longName || meta.shortName || p.naam,
        valuta: meta.currency || p.instrumentValuta,
        koers,
        vorigeSlot: vorige,
        changePct: vorige ? (koers / vorige - 1) * 100 : null,
        geschiedenis,
        lastFetch: Date.now(),
        source: 'live',
      }
      lsSet(`koers-${sym}`, data)
      return data
    } catch (e) {
      errors.push(`${sym}: ${(e as Error).message}`)
    }
  }
  // Fallback: Stooq (gratis delayed CSV, geen key nodig)
  for (const sym of p.yahoo) {
    try {
      const s = sym.toLowerCase().replace(/\.to$/, '.ca').replace(/\.as$/, '.nl').replace(/\.de$/, '.de')
      const res = await throttledFetch(`https://stooq.com/q/d/l/?s=${encodeURIComponent(s)}&i=d`)
      if (!res.ok) continue
      const csv = await res.text()
      const rows = csv.trim().split('\n').slice(1)
      const geschiedenis: Koerspunt[] = rows
        .map(r => { const c = r.split(','); return { datum: c[0] || '', slot: parseFloat(c[4]) } })
        .filter(pt => pt.datum && !isNaN(pt.slot) && pt.slot > 0)
      if (!geschiedenis.length) continue
      const koers = geschiedenis[geschiedenis.length - 1].slot
      const vorige = geschiedenis.length > 1 ? geschiedenis[geschiedenis.length - 2].slot : null
      const data: KoersData = {
        symbol: sym, naam: p.naam, valuta: p.instrumentValuta, koers, vorigeSlot: vorige,
        changePct: vorige ? (koers / vorige - 1) * 100 : null,
        geschiedenis: geschiedenis.slice(-250), lastFetch: Date.now(), source: 'live',
      }
      lsSet(`koers-${sym}`, data)
      return data
    } catch { /* volgende kandidaat */ }
  }
  throw new Error(`Geen koers gevonden voor ${p.ticker} (${p.yahoo.join(', ')}). ${errors.join(' | ')}`)
}

// ---- Dagelijkse marktseries (edelmetalen, FX) — voor Cash & edelmetalen ----

export type MarktSerie = {
  id: string // cache-sleutel, bijv. 'gold'
  naam: string
  yahoo: string[] // kandidaatsymbolen Yahoo chart API (bijv. 'GC=F')
  stooq: string[] // kandidaatsymbolen Stooq CSV (bijv. 'xauusd')
  valuta: string // valuta van de quoted prijs ('USD' per oz / per EUR)
  eenheid: string // 'per oz' of 'per EUR'
}

/** Haal een dagserie op (5 jaar history via Yahoo chart API), Stooq als fallback. Cache: 24 u. */
export async function fetchMarktSerie(serie: MarktSerie, force = false): Promise<KoersData> {
  const cacheKey = `serie-${serie.id}`
  if (!force) {
    const cached = lsGet(cacheKey)
    if (cached && cached.koers && Date.now() - cached.lastFetch < SERIE_TTL_MS) return { ...cached, source: 'cache' }
  }
  const errors: string[] = []
  for (const sym of serie.yahoo) {
    try {
      const res = await throttledFetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5y&interval=1d`)
      if (!res.ok) { errors.push(`${sym}: HTTP ${res.status}`); continue }
      const j = await res.json()
      const result = j?.chart?.result?.[0]
      if (!result) { errors.push(`${sym}: leeg antwoord`); continue }
      const meta = result.meta || {}
      const ts: number[] = result.timestamp || []
      const closes: (number | null)[] = result.indicators?.quote?.[0]?.close || []
      const geschiedenis: Koerspunt[] = ts
        .map((t, i) => ({ datum: new Date(t * 1000).toISOString().slice(0, 10), slot: closes[i] ?? 0 }))
        .filter(pt => pt.slot > 0)
      const koers: number | undefined = meta.regularMarketPrice ?? (geschiedenis.length ? geschiedenis[geschiedenis.length - 1].slot : undefined)
      if (koers === undefined || isNaN(koers)) { errors.push(`${sym}: geen koers in meta`); continue }
      const vorige: number | null = meta.previousClose ?? (geschiedenis.length > 1 ? geschiedenis[geschiedenis.length - 2].slot : null)
      const data: KoersData = {
        symbol: sym,
        naam: meta.longName || meta.shortName || serie.naam,
        valuta: meta.currency || serie.valuta,
        koers,
        vorigeSlot: vorige,
        changePct: vorige ? (koers / vorige - 1) * 100 : null,
        geschiedenis,
        lastFetch: Date.now(),
        source: 'live',
      }
      lsSet(cacheKey, data)
      return data
    } catch (e) {
      errors.push(`${sym}: ${(e as Error).message}`)
    }
  }
  // Fallback: Stooq (gratis dag-CSV, volledige history, geen key nodig)
  for (const sym of serie.stooq) {
    try {
      const res = await throttledFetch(`https://stooq.com/q/d/l/?s=${encodeURIComponent(sym)}&i=d`)
      if (!res.ok) continue
      const csv = await res.text()
      const rows = csv.trim().split('\n').slice(1)
      const geschiedenis: Koerspunt[] = rows
        .map(r => { const c = r.split(','); return { datum: c[0] || '', slot: parseFloat(c[4]) } })
        .filter(pt => pt.datum && !isNaN(pt.slot) && pt.slot > 0)
      if (!geschiedenis.length) continue
      const koers = geschiedenis[geschiedenis.length - 1].slot
      const vorige = geschiedenis.length > 1 ? geschiedenis[geschiedenis.length - 2].slot : null
      const data: KoersData = {
        symbol: sym, naam: serie.naam, valuta: serie.valuta, koers, vorigeSlot: vorige,
        changePct: vorige ? (koers / vorige - 1) * 100 : null,
        geschiedenis, lastFetch: Date.now(), source: 'live',
      }
      lsSet(cacheKey, data)
      return data
    } catch { /* volgende kandidaat */ }
  }
  throw new Error(`Geen serie gevonden voor ${serie.naam} (${[...serie.yahoo, ...serie.stooq].join(', ')}). ${errors.join(' | ')}`)
}

/** Kerngetallen (schuld, cash, revenue, winstmarge, P/E, ...) via Yahoo quoteSummary — best-effort. */
export async function fetchKerngetallen(symbol: string): Promise<Kerngetallen> {
  const cached = leesKernCache(symbol)
  if (cached) return cached
  const res = await throttledFetch(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=price,defaultKeyStatistics,financialData,summaryDetail`)
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Yahoo quoteSummary gaf HTTP ${res.status}: kerngetallen vereisen soms een login. Probeer het over 1 minuut opnieuw — of gebruik 'Fetch company results' voor de officiële documenten.`)
  }
  if (!res.ok) throw new Error(`Kerngetallen ophalen mislukt: HTTP ${res.status} ${res.statusText}`)
  const j = await res.json()
  const qs = j?.quoteSummary?.result?.[0]
  if (!qs) throw new Error('Yahoo quoteSummary gaf een leeg resultaat (mogelijk geblokkeerd of rate-limit).')
  const price = qs.price || {}
  const ks = qs.defaultKeyStatistics || {}
  const fd = qs.financialData || {}
  const sd = qs.summaryDetail || {}
  const kg: Kerngetallen = {
    symbol,
    pe: ks.trailingPE?.raw ?? price.trailingPE?.raw ?? null,
    pb: ks.priceToBook?.raw ?? null,
    schuld: fd.totalDebt?.raw ?? null,
    cash: fd.totalCash?.raw ?? null,
    revenue: fd.totalRevenue?.raw ?? null,
    winstmarge: fd.profitMargins?.raw ?? null,
    dividendYield: sd.dividendYield?.raw ?? null,
    marktkapitalisatie: price.marketCap?.raw ?? null,
    lastFetch: Date.now(),
  }
  lsSet(`kern-${symbol}`, kg)
  return kg
}

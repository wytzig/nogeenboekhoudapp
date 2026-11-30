import { useEffect, useState } from 'react'
import { fetchMarktSerie, type MarktSerie } from './marktdata'

// Gedeelde bron voor cash & edelmetalen: localStorage-override key + marktseries.
export const CASH_EDELMETALEN_LS_KEY = 'opus-cash-edelmetalen-v1'

export type Posities = { goud_oz: number; zilver_oz: number; cash_eur: number; savedAt?: number }
type BronData = { cash_eur: number | null; zilver_oz: number | null; goud_oz: number | null }

export const EDELMETALEN_SERIES: MarktSerie[] = [
  { id: 'gold', naam: 'Goud (XAU/USD)', yahoo: ['GC=F'], stooq: ['xauusd'], valuta: 'USD', eenheid: 'per oz' },
  { id: 'zilver', naam: 'Zilver (XAG/USD)', yahoo: ['SI=F'], stooq: ['xagusd'], valuta: 'USD', eenheid: 'per oz' },
  { id: 'eurusd', naam: 'EUR/USD', yahoo: ['EURUSD=X'], stooq: ['eurusd'], valuta: 'USD', eenheid: 'per EUR', frankfurter: { base: 'EUR', symbol: 'USD', from: '2020-01-01' } },
]

/** Effectieve posities: localStorage-override boven de bron (edelmetalen.json uit cash.txt). */
export function leesPosities(bron: BronData | null): Posities {
  let ov: Posities | null = null
  try { ov = JSON.parse(localStorage.getItem(CASH_EDELMETALEN_LS_KEY) || 'null') } catch { ov = null }
  return {
    goud_oz: ov?.goud_oz ?? bron?.goud_oz ?? 0,
    zilver_oz: ov?.zilver_oz ?? bron?.zilver_oz ?? 0,
    cash_eur: ov?.cash_eur ?? bron?.cash_eur ?? 0,
  }
}

/** Huidige totale waarde (EUR) van het potje Cash & edelmetalen; null zolang de koersen nog laden. */
export function useCashEdelmetalenTotaal(): number | null {
  const [totaal, setTotaal] = useState<number | null>(null)
  useEffect(() => {
    let cancelled = false
    async function run() {
      let bron: BronData | null = null
      try { bron = await (await fetch('/data/edelmetalen.json')).json() } catch { bron = null }
      const pos = leesPosities(bron)
      try {
        const [g, z, f] = await Promise.all(EDELMETALEN_SERIES.map(s => fetchMarktSerie(s, false)))
        const gold = g.geschiedenis[g.geschiedenis.length - 1]?.slot ?? 0
        const zilver = z.geschiedenis[z.geschiedenis.length - 1]?.slot ?? 0
        const fx = f.geschiedenis[f.geschiedenis.length - 1]?.slot || 1
        if (!cancelled) setTotaal(pos.goud_oz * gold / fx + pos.zilver_oz * zilver / fx + pos.cash_eur)
      } catch {
        if (!cancelled) setTotaal(pos.cash_eur) // zonder koersen: alleen de cash-component
      }
    }
    void run()
    return () => { cancelled = true }
  }, [])
  return totaal
}

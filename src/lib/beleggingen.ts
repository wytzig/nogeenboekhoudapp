// Composite pattern voor de Beleggingen-pagina (Growth engine).
// Een GroepNode is een "mandje"/pie (bijv. Cannabis) dat weer kinderen bevat:
// andere groepen of individuele PositieNode's (bedrijven). Alle bewerkingen
// (totalen, flattenen) werken recursief over de boom.

export type PositieNode = {
  type: 'positie'
  id: string // ISIN
  naam: string
  ticker: string
  isin: string
  sector: string
  quantity: number
  avgPrice: number
  price: number
  instrumentValuta: string
  valueInstrument: number
  fx: number
  waardeEur: number
  rendementEur: number
  yahoo: string[]
  dividendenEur: number
}

export type GroepNode = {
  type: 'groep'
  id: string
  naam: string
  children: BeleggingNode[]
}

export type BeleggingNode = PositieNode | GroepNode

export type BeleggingenData = {
  bron: string
  gegenereerd: string
  periode?: { van: string; tot: string }
  account: {
    id?: string
    deposits_eur?: number
    withdrawals_eur?: number
    realised_return_eur?: number
    open_return_eur?: number
    open_return_change_eur?: number
    dividends_eur?: number
    interest_eur?: number
    fx_fee_eur?: number
    third_party_fees_eur?: number
    account_value_eur?: number
  }
  cash: {
    eur_cash?: number
    eur_settled_cash?: number
    eur_cash_in_banks?: number
    qmmf?: { naam: string; isin: string; quantity: number; prijs: number; waarde: number }[]
  }
  totaalPositiesEur: number
  dividendenPerInstrument?: Record<string, number>
  boom: GroepNode
}

export type BedrijvenDocumenten = {
  conventie: string
  gegenereerd: string
  documenten: { ticker: string; bestand: string; url: string; path: string; size: number }[]
}

export function isGroep(n: BeleggingNode): n is GroepNode {
  return n.type === 'groep'
}
export function isPositie(n: BeleggingNode): n is PositieNode {
  return n.type === 'positie'
}

/** Alle blad-posities onder een node (recursief). */
export function positiesVan(n: BeleggingNode): PositieNode[] {
  return isGroep(n) ? n.children.flatMap(positiesVan) : [n]
}

/** Totale waarde in EUR van een node (recursief). */
export function waardeVan(n: BeleggingNode): number {
  return isGroep(n) ? n.children.reduce((a, c) => a + waardeVan(c), 0) : n.waardeEur
}

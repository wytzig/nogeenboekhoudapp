import { useCallback, useEffect, useState } from 'react'

export type Kleurschema = {
  id: string
  name: string
  description: string
  mode: 'light' | 'dark'
  /** Kleuren voor de preview-kaarten (en als basis voor de CSS-variabelen in index.css). */
  swatches: { bg: string; surface: string; panel: string; chip: string; accent: string; text: string; head: string; edge: string }
}

export const KLEURSCHEMAS: Kleurschema[] = [
  { id: 'nacht', name: 'Nacht', description: 'Diepgroen met goud — de standaard.', mode: 'dark', swatches: { bg: '#0d1915', surface: '#12231c', panel: '#16281f', chip: '#203328', accent: '#e2c581', text: '#f0efdf', head: '#f0dfaf', edge: '#35493a' } },
  { id: 'oceaan', name: 'Oceaan', description: 'Donkerblauw met cyaan-accent.', mode: 'dark', swatches: { bg: '#081420', surface: '#0d1c2a', panel: '#10222f', chip: '#12242f', accent: '#4cc3d9', text: '#dbe7ee', head: '#e8f1f6', edge: '#1d3346' } },
  { id: 'zonsondergang', name: 'Zonsondergang', description: 'Warm donker met ember-oranje.', mode: 'dark', swatches: { bg: '#1a100d', surface: '#241611', panel: '#2b1c15', chip: '#33211a', accent: '#e8915a', text: '#f3e4da', head: '#f7e8dd', edge: '#4a2f24' } },
  { id: 'mono', name: 'Monochroom', description: 'Donker grijs — strak en rustig.', mode: 'dark', swatches: { bg: '#0f1012', surface: '#151719', panel: '#1b1d20', chip: '#202225', accent: '#d4d4d8', text: '#e8e8ea', head: '#f4f4f5', edge: '#2c2f33' } },
  { id: 'trump', name: 'Trump', description: 'Amerikaans marineblauw met gouden randen.', mode: 'dark', swatches: { bg: '#0a1430', surface: '#0e1c42', panel: '#13244f', chip: '#1a2c5c', accent: '#e3c25c', text: '#e9edf7', head: '#f6eed2', edge: '#857134' } },
  { id: 'bitcoin', name: 'Bitcoin', description: 'Bitcoin-oranje (#F7931A) op warm donker.', mode: 'dark', swatches: { bg: '#161310', surface: '#1e1a15', panel: '#262019', chip: '#2e2820', accent: '#f7931a', text: '#f6efe6', head: '#ffcf8f', edge: '#4d4335' } },
]

const SCHEMA_KEY = 'opus-kleurschema'
const BEWEGING_KEY = 'opus-beweging'

export type Instellingen = {
  schema: Kleurschema
  dark: boolean
  setSchema: (id: string) => void
  cycleSchema: () => void
  overgangen: boolean
  setOvergangen: (v: boolean) => void
}

export function useInstellingen(): Instellingen {
  const [schemaId, setSchemaId] = useState<string>(() => {
    try { return localStorage.getItem(SCHEMA_KEY) || 'nacht' } catch { return 'nacht' }
  })
  const [overgangen, setOvergangenState] = useState<boolean>(() => {
    try { return (localStorage.getItem(BEWEGING_KEY) ?? '1') === '1' } catch { return true }
  })
  const schema = KLEURSCHEMAS.find(s => s.id === schemaId) ?? KLEURSCHEMAS[0]
  const setSchema = useCallback((id: string) => {
    setSchemaId(id)
    try { localStorage.setItem(SCHEMA_KEY, id) } catch { /* private mode */ }
  }, [])
  const cycleSchema = useCallback(() => {
    setSchemaId(cur => {
      const i = KLEURSCHEMAS.findIndex(s => s.id === cur)
      const next = KLEURSCHEMAS[(i + 1) % KLEURSCHEMAS.length]
      try { localStorage.setItem(SCHEMA_KEY, next.id) } catch { /* private mode */ }
      return next.id
    })
  }, [])
  const setOvergangen = useCallback((v: boolean) => {
    setOvergangenState(v)
    try { localStorage.setItem(BEWEGING_KEY, v ? '1' : '0') } catch { /* private mode */ }
  }, [])
  // Snelle toets: 't' wisselt naar het volgende kleurschema (niet terwijl je typt).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 't' && e.key !== 'T') return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      cycleSchema()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cycleSchema])
  return { schema, dark: schema.mode === 'dark', setSchema, cycleSchema, overgangen, setOvergangen }
}

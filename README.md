# wytzig's boekhouding — lokale development setup

React 19 + Vite 8 + Tailwind CSS 4 (Figma Make export), gekoppeld aan de lokale datalaag van `Boekhouding/`.

## 1. Vereisten

- Node.js LTS + npm — geïnstalleerd via `winget install --id OpenJS.NodeJS.LTS -e`
  check: `node -v` en `npm -v`
- Python 3.10+ (voor de data-pipeline; al aanwezig)

## 2. Installeren en starten (VS Code → Terminal in deze map)

```powershell
cd "C:\Users\Admin\Documents\Digital documents\Boekhouding\app\boekhoudapp"
npm install
npm run dev
```

Open daarna **http://localhost:8443** in de browser (poort 8443 staat in `vite.config.ts`; override met `PORT` env var).

Build-check (TypeScript + bundle in één keer):

```powershell
npx tsc --noEmit
npm run build
npm run preview   # serveer de productie-build op http://localhost:8443
```

## 3. Koppeling met de datalaag

Bij opstarten laadt de app:

- `/data/transacties.json` — alle transacties uit `jaar-2026/02-verwerkt/transacties-asn-2025-2026.csv`
- `/data/maandtotalen.json` — inkomsten / uitgaven / saldo + per-categorie per kalendermaand (1e t/m einde maand)
- `/data/beleggingen.json` — Growth engine: composite boom uit de T212 activity statement (groep = mandje/sector, blad = positie)
- `/data/bedrijven-documenten.json` — index van bedrijfsdocumenten (jaarrapporten/results)
- `/data/documenten.json` — bronbestanden uit `01-bronnen/`

Deze staan in `public/data/` (Vite serveert `public/` op `/`) en worden geregenereerd met:

```powershell
cd "C:\Users\Admin\Documents\Digital documents\Boekhouding"
python tools\exporteer_data_naar_app.py
```

Daarna in de dev-server de pagina herladen.

Volledige pipeline (bron → datalaag → app):

```powershell
cd "C:\Users\Admin\Documents\Digital documents\Boekhouding"
python tools\asn_csv_naar_transacties.py   # 01-bronnen/bank/*.csv  -> 02-verwerkt/transacties-*.csv
python tools\genereer_budget.py            # -> Budget 2026.xlsx + vergelijking-2025.md
python tools\maak_diagrammen.py            # -> 02-verwerkt/diagrammen/*.png
python tools\parseer_trading212.py         # 01-bronnen/broker/*.pdf -> 02-verwerkt/trading212-posities.json
python tools\exporteer_data_naar_app.py    # -> app/boekhoudapp/public/data/*.json
```

Bedrijfsdocumenten (jaarrapporten/results PDF's) voor de Beleggingen-pagina:
zet ze in `jaar-2026/01-bronnen/bedrijven/<TICKER>/` (bijv. `PNL/annual-report-2025.pdf`)
en run daarna `exporteer_data_naar_app.py` — ze verschijnen in de app onder "Fetch company
results" met een in-app PDF-viewer en downloadknop (`public/documenten/` wordt meegeëxporteerd).

## 4. Structuur

- `src/App.tsx` — dashboard + alle pagina's behalve Beleggingen
- `src/pages/BeleggingenPage.tsx` — Growth engine (T212): donut per mandje, recursieve composite-boom, company-modal met koers/kerngetallen/documenten
- `src/lib/beleggingen.ts` — composite types (`GroepNode`/`PositieNode`) + recursieve helpers
- `src/lib/marktdata.ts` — koersen (Yahoo, Stooq-fallback) + kerngetallen met expliciete rate-limits en cache
- `src/lib/icons.tsx` — gedeelde iconen (CBS-inflatie hook zit in `App.tsx`)
- `public/data/` + `public/documenten/` — gegenereerde data uit de datalaag (niet handmatig bewerken; staat in `.gitignore`)
- `vite.config.ts` — Vite + Figma Make plugins, `@` alias naar `src`

## 5. Nog n.t.b. (volgende stappen)

Potjes/vermogenswaardes en pensioenwaarden — die koppelen we later aan de ASN/ABN/ABP jaaroverzichten (zie `functioneel-design-boekhoudapp.md`).

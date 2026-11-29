# magnus opus — lokale development setup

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

Bij opstarten laadt de app (`src/App.tsx`):

- `/data/transacties.json` — alle transacties uit `jaar-2026/02-verwerkt/transacties-asn-2025-2026.csv`
- `/data/maandtotalen.json` — inkomsten / uitgaven / saldo per financières maand (24e t/m 23e)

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
python tools\exporteer_data_naar_app.py    # -> app/boekhoudapp/public/data/*.json
```

## 4. Structuur

- `src/App.tsx` — de volledige app in één bestand (zie `AGENTS.md`: houd prototype-cohesie)
- `public/data/` — gegenereerde JSON uit de datalaag (niet handmatig bewerken)
- `vite.config.ts` — Vite + Figma Make plugins, `@` alias naar `src`

## 5. Nog demo/fictief (volgende stappen)

Potjes/vermogenswaardes, Beleggingen-posities (incl. PostNL), pensioenwaarden — die koppelen we later aan de T212/ASN jaaroverzichten en marktdata (zie `functioneel-design-boekhoud-magnus-opus.md`).

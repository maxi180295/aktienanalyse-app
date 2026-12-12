# Aktienanalyse – Browser-Prototyp (v0.1)

Tägliches Briefing zur Watchlist, Analyse je Aktie (Kursverlauf, Trend, Risikostufe 1–5,
bewertete Nachrichten, Ausblick in Szenarien, Einsteiger-Tipp) und ein Frage-Chat.
Läuft komplett kostenlos im Browser, ohne KI-Schlüssel. **Keine Anlageberatung.**

## Starten
```bash
npm install
npm run dev        # Entwicklungsserver, http://localhost:5173
npm run build      # erzeugt dist/index.html (eine einzige Datei, im Browser öffnen)
npm test           # Tests für Kennzahlen, News-Bewertung und Analyse
npx tsx scripts/update.ts full daten   # alle Tagesdaten → Ordner daten/
npx tsx scripts/update.ts live daten   # nur aktuelle Kurse + Tagesverlauf
```
## Daten
Die App lädt `overview.json` (alle Werte kompakt), `live.json` (Kurse alle 15 Minuten) und `s/<SYMBOL>.json` (Historie + News je Aktie) aus `VITE_DATA_BASE` – auf GitHub Pages ist das der Branch `daten` dieses Repos.
Der Workflow `daten.yml` erzeugt sie: werktags alle 15 Minuten Kurse, um 08:30 und 22:30 UTC alles (Historie, News, Signale). Universum: DAX, MDAX, Europa-Auswahl, S&P 500 und Nasdaq-100 (aus Wikipedia), Japan, Hongkong/China, weitere Asien (`scripts/lists.ts`).
Erfundene Beispieldaten gibt es nur als deutlich markierte Vorschau.

## Funktionen (v0.4)
Markt mit Indizes, Suche, Top-Listen, Heatmap · Branchenansicht · Vergleich von bis zu 4 Aktien · Musterdepot mit Spielgeld (Wechselkurse aus live.json) · Kursalarme (solange die App offen ist) · Dunkelmodus · Sekunden-Live für US-Aktien mit eigenem Finnhub-Schlüssel · Detailseite mit Trend-Kacheln, Monatsrenditen, 52-Wochen-Spanne und statistischer 3-Monats-Spanne (Trend halbiert, Bänder ±1σ/±2σ, keine Vorhersage).

## Kauf-/Verkaufssignal
`src/core/signal.ts`: Punktzahl −100 bis +100 aus Trend (±30), Momentum 6 Monate (±25), RSI (±15), Nachrichten (±15) und Risiko (−15 bis +5). Stufen: Kaufen ≥ 40, Eher kaufen ≥ 15, Halten, Eher verkaufen ≤ −15, Verkaufen ≤ −40. Regelbasiert, keine persönliche Anlageberatung.
Unter „Einstellungen“ lässt sich eine `data.json` auch von Hand laden.

## Einmalig: GitHub Pages einschalten
Im Repository unter **Settings → Pages → Build and deployment → Source** „GitHub Actions“ wählen. Danach läuft die App unter `https://<benutzername>.github.io/aktienanalyse-app/` und wird werktags um 22:30 UTC mit neuen Daten aktualisiert (Kurse: Yahoo Finance, Schlagzeilen: Google News + Yahoo).

## Aufbau
```
src/core/        reine Logik, ohne Browser-Abhängigkeit (läuft unverändert in der iOS-App)
  indicators.ts  SMA, RSI, Volatilität, max. Rückschlag
  analysis.ts    Trend, Risikostufe, Auffälligkeiten
  news.ts        regelbasierte Bewertung von Schlagzeilen (DE/EN)
  engine.ts      Schnittstelle "TextEngine" + Platzhalter ClaudeEngine
  rule-engine.ts kostenlose Text-Engine: Briefing, Einschätzung, Szenarien, Antworten
src/data/        Datenquellen hinter der Schnittstelle DataProvider (Demo, Snapshot)
src/ui/          Oberfläche (Vanilla TypeScript), Speicher-Schicht
scripts/         fetch-data.mjs: Yahoo Finance → data.json
.github/workflows/daily.yml  werktags Daten holen, testen, bauen, auf GitHub Pages veröffentlichen
```

## Weg zur iOS-App
Die App ist eine reine Web-App. Für iOS wird sie mit **Capacitor** in eine native Hülle gepackt
(`npm i @capacitor/core @capacitor/ios && npx cap add ios`, dann in Xcode bauen).
Dort kann ein zusätzlicher Provider die Kurse direkt abrufen (keine Browser-CORS-Sperre),
`ui/store.ts` wechselt auf Capacitor Preferences, Push-Mitteilungen fürs Morgen-Briefing kommen dazu.

## KI später einschalten
`ClaudeEngine` in `src/core/engine.ts` ist vorbereitet. Der API-Schlüssel gehört nie in die App,
sondern auf einen kleinen Server (z. B. Cloudflare Worker), den die App aufruft.
Plan laut Konzept: Haiku für tägliches Briefing und Chat, Sonnet wöchentlich, Opus auf Knopfdruck.

// Gemeinsame Datentypen. Reines TypeScript ohne Browser-Abhängigkeiten,
// damit der Kern später unverändert in der iOS-App (Capacitor) läuft.

export type Market = 'DE' | 'EU' | 'US' | 'ASIA';

export interface Instrument {
  symbol: string;        // Yahoo-Symbol, z. B. "SAP.DE", "AAPL", "7203.T"
  name: string;
  market: Market;
  currency: string;      // "EUR", "USD", "JPY" ...
  sector: string;
  kind: 'Aktie' | 'ETF';
  dividendYield?: number; // in Prozent, falls bekannt
}

export interface Candle {
  date: string;  // YYYY-MM-DD
  close: number;
  volume?: number;
}

export interface NewsItem {
  title: string;
  source: string;
  date: string;     // YYYY-MM-DD
  url?: string;
}

export interface StockData {
  instrument: Instrument;
  candles: Candle[];   // aufsteigend nach Datum, idealerweise >= 1 Jahr
  news: NewsItem[];
}

export interface Snapshot {
  generatedAt: string;          // ISO-Zeitpunkt
  source: 'demo' | 'yahoo' | string;
  stocks: StockData[];
}

// ---- Ergebnisse der Analyse ----

export type Level = 1 | 2 | 3 | 4 | 5;
export type Tone = 'positiv' | 'neutral' | 'negativ';

export interface Metrics {
  last: number;
  change1d: number;   // Prozent
  change1w: number;
  change1m: number;
  change1y: number;
  sma50: number | null;
  sma200: number | null;
  rsi14: number | null;
  volatility: number; // annualisiert, Prozent
  maxDrawdown: number; // Prozent (negativ), letzte 12 Monate
  high52: number;
  low52: number;
}

export interface ScoredNews extends NewsItem {
  tone: Tone;
  score: number;      // -1 .. +1
  reason: string;     // kurze Begründung, z. B. Schlüsselwörter
}

export interface Analysis {
  symbol: string;
  metrics: Metrics;
  trend: { label: 'Aufwärtstrend' | 'Seitwärts' | 'Abwärtstrend'; strength: Level; explanation: string };
  risk: { level: Level; label: string; reasons: string[] };
  news: ScoredNews[];
  newsTone: Tone;
  signals: string[];   // auffällige Punkte des Tages
  signal: import('./signal').Signal;
}

export interface Report {
  headline: string;
  summary: string;
  riskText: string;
  outlook: { title: string; text: string }[];
  beginnerTip: string;
}

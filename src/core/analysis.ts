// Analyse-Engine: aus Kursen und News werden Kennzahlen, Trend, Risiko und Signale.
// Läuft komplett lokal und kostenlos.
import type { Analysis, Level, Metrics, StockData } from './types';
import { ago, maxDrawdown, pctChange, rsi, sma, volatility } from './indicators';
import { overallTone, scoreHeadline } from './news';
import { computeSignal } from './signal';

const clampLevel = (n: number): Level => Math.max(1, Math.min(5, Math.round(n))) as Level;

export function computeMetrics(closes: number[]): Metrics {
  const last = closes[closes.length - 1];
  const year = closes.slice(-253);
  return {
    last,
    change1d: pctChange(ago(closes, 1), last),
    change1w: pctChange(ago(closes, 5), last),
    change1m: pctChange(ago(closes, 21), last),
    change1y: pctChange(ago(closes, 252), last),
    sma50: sma(closes, 50),
    sma200: sma(closes, 200),
    rsi14: rsi(closes.slice(-120)),
    volatility: volatility(closes),
    maxDrawdown: maxDrawdown(year),
    high52: Math.max(...year),
    low52: Math.min(...year),
  };
}

export function analyze(data: StockData): Analysis {
  const closes = data.candles.map(c => c.close);
  const m = computeMetrics(closes);

  // --- Trend: Lage zu den gleitenden Durchschnitten + 3-Monats-Steigung
  let t = 0;
  if (m.sma50 && m.last > m.sma50) t++; else if (m.sma50) t--;
  if (m.sma200 && m.last > m.sma200) t++; else if (m.sma200) t--;
  if (m.sma50 && m.sma200) t += m.sma50 > m.sma200 ? 1 : -1;
  const ch3m = pctChange(ago(closes, 63), m.last);
  if (ch3m > 5) t++; else if (ch3m < -5) t--;
  const label: Analysis['trend']['label'] = t >= 2 ? 'Aufwärtstrend' : t <= -2 ? 'Abwärtstrend' : 'Seitwärts';
  const strength = clampLevel(1 + Math.abs(t));
  const explanation =
    label === 'Aufwärtstrend'
      ? 'Der Kurs liegt über seinen Durchschnitten der letzten 50 und 200 Tage – die Richtung zeigt nach oben.'
      : label === 'Abwärtstrend'
        ? 'Der Kurs liegt unter seinen Durchschnitten der letzten 50 und 200 Tage – die Richtung zeigt nach unten.'
        : 'Keine klare Richtung: Der Kurs pendelt um seine Durchschnittswerte.';

  // --- Risiko: Schwankung, Rückschläge, Tagesbewegung, Nachrichtenlage
  const reasons: string[] = [];
  let r = m.volatility < 15 ? 1 : m.volatility < 25 ? 2 : m.volatility < 35 ? 3 : m.volatility < 50 ? 4 : 5;
  reasons.push(`Schwankung (Volatilität) ${m.volatility.toFixed(0)} % pro Jahr – ${volWord(m.volatility)}.`);
  if (m.maxDrawdown < -30) { r += 1; reasons.push(`Im letzten Jahr ging es zwischenzeitlich um ${Math.abs(m.maxDrawdown).toFixed(0)} % nach unten.`); }
  else reasons.push(`Größter Rückschlag im letzten Jahr: ${Math.abs(m.maxDrawdown).toFixed(0)} %.`);
  if (Math.abs(m.change1d) > 4) { r += 0.5; reasons.push(`Heute ungewöhnlich starke Bewegung (${fmtPct(m.change1d)}).`); }
  const news = data.news.map(scoreHeadline);
  const newsTone = overallTone(news);
  if (newsTone === 'negativ') { r += 0.5; reasons.push('Die aktuellen Nachrichten sind überwiegend negativ.'); }
  if (data.instrument.kind === 'ETF') { r -= 1; reasons.push('Breit gestreuter ETF: Einzelfirmen-Risiko ist stark verringert.'); }
  const level = clampLevel(r);
  const riskLabel = ['', 'Niedrig', 'Eher niedrig', 'Mittel', 'Erhöht', 'Hoch'][level];

  // --- Auffälligkeiten
  const signals: string[] = [];
  if (m.rsi14 !== null && m.rsi14 > 70) signals.push(`RSI bei ${m.rsi14.toFixed(0)}: Die Aktie ist zuletzt stark gestiegen und könnte "heiß gelaufen" sein.`);
  if (m.rsi14 !== null && m.rsi14 < 30) signals.push(`RSI bei ${m.rsi14.toFixed(0)}: Die Aktie ist zuletzt stark gefallen ("überverkauft").`);
  if (m.last >= m.high52 * 0.98) signals.push('Kurs nahe am 52-Wochen-Hoch.');
  if (m.last <= m.low52 * 1.02) signals.push('Kurs nahe am 52-Wochen-Tief.');
  if (Math.abs(m.change1d) > 3) signals.push(`Starke Tagesbewegung: ${fmtPct(m.change1d)}.`);
  const crossed = crossedSma(closes);
  if (crossed) signals.push(crossed);

  const base = { symbol: data.instrument.symbol, metrics: m, trend: { label, strength, explanation }, risk: { level, label: riskLabel, reasons }, news, newsTone, signals };
  return { ...base, signal: computeSignal(base as Analysis, closes) } as Analysis;
}

function crossedSma(closes: number[]): string | null {
  if (closes.length < 206) return null;
  const now50 = sma(closes, 50)!, now200 = sma(closes, 200)!;
  const prev = closes.slice(0, -5);
  const p50 = sma(prev, 50)!, p200 = sma(prev, 200)!;
  if (p50 <= p200 && now50 > now200) return '"Golden Cross": Der 50-Tage-Schnitt hat den 200-Tage-Schnitt nach oben gekreuzt – gilt als positives Trendsignal.';
  if (p50 >= p200 && now50 < now200) return '"Death Cross": Der 50-Tage-Schnitt ist unter den 200-Tage-Schnitt gefallen – gilt als negatives Trendsignal.';
  return null;
}

export function volWord(v: number): string {
  return v < 15 ? 'ruhig' : v < 25 ? 'normal für eine große Aktie' : v < 35 ? 'deutlich schwankend' : v < 50 ? 'stark schwankend' : 'sehr stark schwankend';
}

export const fmtPct = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x).toFixed(1).replace('.', ',') + ' %';

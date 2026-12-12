// Regelbasiertes Kauf-/Verkaufssignal aus mehreren nachvollziehbaren Faktoren.
// Ergebnis: Punktzahl -100 (starkes Verkaufssignal) bis +100 (starkes Kaufsignal).
import type { Analysis } from './types';
import { ago, pctChange } from './indicators';

export type SignalLabel = 'Kaufen' | 'Eher kaufen' | 'Halten' | 'Eher verkaufen' | 'Verkaufen';

export interface Factor { name: string; points: number; max: number; text: string }
export interface Signal { score: number; label: SignalLabel; factors: Factor[] }

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function signalLabel(score: number): SignalLabel {
  return score >= 40 ? 'Kaufen' : score >= 15 ? 'Eher kaufen' : score > -15 ? 'Halten' : score > -40 ? 'Eher verkaufen' : 'Verkaufen';
}

export function computeSignal(a: Analysis, closes: number[]): Signal {
  const m = a.metrics;
  const f: Factor[] = [];

  // 1) Trend (max ±30): Lage zu 50- und 200-Tage-Schnitt
  let t = 0;
  if (m.sma200) t += m.last > m.sma200 ? 15 : -15;
  if (m.sma50 && m.sma200) t += m.sma50 > m.sma200 ? 10 : -10;
  if (m.sma50) t += m.last > m.sma50 ? 5 : -5;
  const parts: string[] = [];
  if (m.sma200) parts.push(`${m.last > m.sma200 ? 'über' : 'unter'} 200-Tage-Schnitt`);
  if (m.sma50) parts.push(`${m.last > m.sma50 ? 'über' : 'unter'} 50-Tage-Schnitt`);
  f.push({ name: 'Trend', points: t, max: 30, text: parts.length ? 'Kurs ' + parts.join(', ') : 'Zu wenig Kursdaten' });

  // 2) Momentum (max ±25): Entwicklung 6 Monate
  const ch6 = pctChange(ago(closes, 126), m.last);
  const mo = Math.round(clamp(ch6, -25, 25));
  f.push({ name: 'Momentum', points: mo, max: 25, text: `${ch6 >= 0 ? '+' : ''}${ch6.toFixed(0)} % in 6 Monaten` });

  // 3) RSI (max ±15): überkauft = Abzug, überverkauft im Aufwärtstrend = Bonus
  let r = 0, rt = 'RSI im normalen Bereich';
  if (m.rsi14 !== null) {
    if (m.rsi14 > 75) { r = -15; rt = `RSI ${m.rsi14.toFixed(0)}: stark heiß gelaufen`; }
    else if (m.rsi14 > 70) { r = -8; rt = `RSI ${m.rsi14.toFixed(0)}: heiß gelaufen`; }
    else if (m.rsi14 < 30) { r = t > 0 ? 15 : 5; rt = `RSI ${m.rsi14.toFixed(0)}: überverkauft${t > 0 ? ' bei positivem Trend' : ''}`; }
    else if (m.rsi14 < 40 && t > 0) { r = 6; rt = `RSI ${m.rsi14.toFixed(0)}: Rücksetzer bei positivem Trend`; }
  }
  f.push({ name: 'Überhitzung (RSI)', points: r, max: 15, text: rt });

  // 4) Nachrichten (max ±15)
  const avg = a.news.length ? a.news.reduce((s, n) => s + n.score, 0) / a.news.length : 0;
  const nw = Math.round(clamp(avg * 25, -15, 15));
  f.push({ name: 'Nachrichten', points: nw, max: 15, text: a.news.length ? `Schlagzeilen überwiegend ${a.newsTone}` : 'Keine aktuellen Schlagzeilen' });

  // 5) Risiko (max -15): hohe Schwankung dämpft das Signal
  const rk = a.risk.level >= 5 ? -15 : a.risk.level === 4 ? -8 : a.risk.level <= 2 ? 5 : 0;
  f.push({ name: 'Risiko', points: rk, max: 15, text: `Risikostufe ${a.risk.level}/5 (${a.risk.label})` });

  const score = clamp(f.reduce((s, x) => s + x.points, 0), -100, 100);
  return { score, label: signalLabel(score), factors: f };
}

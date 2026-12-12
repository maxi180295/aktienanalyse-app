// Technische Kennzahlen. Bewusst einfach und gut erklärbar.

export function pctChange(from: number, to: number): number {
  return from === 0 ? 0 : ((to - from) / from) * 100;
}

export function sma(values: number[], period: number): number | null {
  if (values.length < period) return null;
  let s = 0;
  for (let i = values.length - period; i < values.length; i++) s += values[i];
  return s / period;
}

/** RSI nach Wilder (14 Tage). 0–100; > 70 gilt als "heiß gelaufen", < 30 als "überverkauft". */
export function rsi(values: number[], period = 14): number | null {
  if (values.length <= period) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

/** Annualisierte Volatilität in Prozent aus täglichen Log-Renditen. */
export function volatility(values: number[], days = 252): number {
  const v = values.slice(-days - 1);
  if (v.length < 3) return 0;
  const r: number[] = [];
  for (let i = 1; i < v.length; i++) r.push(Math.log(v[i] / v[i - 1]));
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}

/** Größter Rückgang vom Hoch zum Tief in Prozent (negativ). */
export function maxDrawdown(values: number[]): number {
  let peak = -Infinity, mdd = 0;
  for (const x of values) {
    if (x > peak) peak = x;
    const dd = (x - peak) / peak;
    if (dd < mdd) mdd = dd;
  }
  return mdd * 100;
}

/** Wert vor n Handelstagen (oder erster verfügbarer). */
export function ago(values: number[], n: number): number {
  return values[Math.max(0, values.length - 1 - n)];
}

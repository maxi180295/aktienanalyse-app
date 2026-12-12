// Datenquellen hinter einer gemeinsamen Schnittstelle – austauschbar.
//  • DemoProvider:     erzeugt realistische Beispielkurse offline (für Tests/Artifact).
//  • SnapshotProvider: liest eine data.json, die das Skript scripts/fetch-data.mjs täglich
//                      aus Yahoo Finance erzeugt (z. B. per GitHub Action).
//  • Später (iOS):     ein Provider, der Yahoo/Finnhub direkt nativ abfragt.
import type { Snapshot, StockData, NewsItem, Candle } from '../core/types';
import { UNIVERSE } from './universe';

export interface DataProvider {
  readonly id: string;
  readonly label: string;
  load(): Promise<Snapshot>;
}

export class SnapshotProvider implements DataProvider {
  readonly id = 'snapshot';
  readonly label = 'Tagesdaten (Yahoo Finance)';
  constructor(private source: string | Snapshot) {}
  async load(): Promise<Snapshot> {
    if (typeof this.source !== 'string') return validate(this.source);
    const res = await fetch(this.source, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Daten konnten nicht geladen werden (${res.status})`);
    return validate(await res.json());
  }
}

export function validate(x: unknown): Snapshot {
  const s = x as Snapshot;
  if (!s || !Array.isArray(s.stocks)) throw new Error('Ungültige Datendatei: "stocks" fehlt.');
  s.stocks = s.stocks.filter(st => st?.instrument?.symbol && Array.isArray(st.candles) && st.candles.length > 30);
  for (const st of s.stocks) st.news = Array.isArray(st.news) ? st.news : [];
  return s;
}

// ---------- Demo ----------

function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const NEWS_TPL: [string, number][] = [
  ['Beispiel: {n} übertrifft Erwartungen im Quartal', 1], ['Beispiel: {n} hebt Prognose für das Gesamtjahr an', 1],
  ['Beispiel: Analysten stufen {n} hoch', 1], ['Beispiel: {n} meldet großen Auftrag', 1],
  ['Beispiel: {n} verfehlt Umsatzziel knapp', -1], ['Beispiel: Analyst stuft {n} ab', -1],
  ['Beispiel: Zölle belasten {n}', -1], ['Beispiel: {n} senkt Prognose', -1],
  ['Beispiel: {n} stellt neue Produkte vor', 0], ['Beispiel: Hauptversammlung von {n} im Frühjahr', 0],
  ['Beispiel: {n} ernennt neuen Finanzvorstand', 0], ['Beispiel: Branche im Fokus – was {n} plant', 0],
];

export class DemoProvider implements DataProvider {
  readonly id = 'demo';
  readonly label = 'Beispieldaten (erfunden, offline)';
  async load(): Promise<Snapshot> {
    const today = new Date();
    const daySeed = Math.floor(today.getTime() / 864e5);
    const stocks: StockData[] = UNIVERSE.map(u => {
      const r = rng(hash(u.symbol));
      const drift = (r() - 0.4) * 0.6;            // Jahrestrend -24 % .. +36 %
      const dv = u.vol / 100 / Math.sqrt(252);
      const candles: Candle[] = [];
      const d = new Date(today); d.setDate(d.getDate() - 420);
      let p = u.start;
      const r2 = rng(hash(u.symbol) ^ daySeed);   // letzter Tag ändert sich täglich
      while (d <= today) {
        const wd = d.getDay();
        if (wd !== 0 && wd !== 6) {
          const isLast = ymd(d) === ymd(today);
          const z = (isLast ? r2() + r2() + r2() - 1.5 : r() + r() + r() - 1.5) * 2;
          p = p * Math.exp(drift / 252 + dv * z);
          candles.push({ date: ymd(d), close: Math.round(p * 100) / 100 });
        }
        d.setDate(d.getDate() + 1);
      }
      const news: NewsItem[] = [];
      const n = 2 + Math.floor(r2() * 3);
      for (let i = 0; i < n; i++) {
        const bias = drift > 0.1 ? 1 : drift < -0.05 ? -1 : 0;
        const pool = NEWS_TPL.filter(t => r2() < 0.5 || t[1] === bias);
        const t = pool[Math.floor(r2() * pool.length)];
        const nd = new Date(today); nd.setDate(nd.getDate() - i * 2 - Math.floor(r2() * 2));
        if (!news.some(x => x.title === t[0].replace('{n}', u.name))) news.push({ title: t[0].replace('{n}', u.name), source: 'Demo', date: ymd(nd) });
      }
      const { start: _s, vol: _v, ...instrument } = u;
      return { instrument, candles, news };
    });
    return { generatedAt: today.toISOString(), source: 'demo', stocks };
  }
}

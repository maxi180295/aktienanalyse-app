// Lädt die Übersicht, Live-Kurse und Details einzelner Aktien.
// Quelle: Branch "daten" des GitHub-Repos (per VITE_DATA_BASE) oder ./data/ neben der App.
import type { StockData } from '../core/types';
import { analyze } from '../core/analysis';
import { scoreHeadline, overallTone } from '../core/news';
import type { Live, Overview, OvStock } from './overview';
import { DemoProvider, validate } from './provider';

export const DATA_BASE = import.meta.env.VITE_DATA_BASE || './data/';
export const fname = (s: string) => s.replace(/[^A-Za-z0-9.-]/g, '_') + '.json';

async function get<T>(path: string): Promise<T> {
  const r = await fetch(DATA_BASE + path + (path.startsWith('s/') ? '' : `?t=${Math.floor(Date.now() / 60000)}`), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json() as Promise<T>;
}

export const loadOverview = () => get<Overview>('overview.json');
export const loadLive = () => get<Live>('live.json').catch(() => null);
export const loadStock = async (sym: string) => validateStock(await get<StockData>('s/' + fname(sym)));

function validateStock(d: StockData): StockData {
  return validate({ generatedAt: '', source: '', stocks: [d] }).stocks[0] ?? (() => { throw new Error('Keine Kursdaten'); })();
}

/** Live-Kurs in die Tageshistorie einer Aktie übernehmen. */
export function mergeLive(d: StockData, live: Live | null): StockData {
  const q = live?.q[d.instrument.symbol];
  if (!q || !q[0]) return d;
  const candles = [...d.candles];
  const today = live!.at.slice(0, 10);
  const last = candles[candles.length - 1];
  if (last.date >= today) candles[candles.length - 1] = { ...last, close: q[0] };
  else if (Math.abs(q[0] - last.close) > 1e-9 && q[1] && Math.abs(q[1] - last.close) / last.close < 0.002) candles.push({ date: today, close: q[0] });
  return { ...d, candles };
}

export function toOv(d: StockData, group = 'Vorschau'): OvStock {
  const a = analyze(d), m = a.metrics, c = d.candles;
  return {
    s: d.instrument.symbol, n: d.instrument.name, g: [group], mk: d.instrument.market, cur: d.instrument.currency, sec: d.instrument.sector, kind: d.instrument.kind,
    last: m.last, prev: c[c.length - 2].close, d1: m.change1d, w1: m.change1w, m1: m.change1m, y1: m.change1y,
    sp: c.slice(-30).map(x => x.close), sig: a.signal.score, sl: a.signal.label, risk: a.risk.level, tr: a.trend.label,
    news: a.news.slice(0, 3).map(n => ({ t: n.title, src: n.source, d: n.date, u: n.url, tone: n.tone })),
  };
}

/** Vorschau mit erfundenen Daten (nur auf ausdrücklichen Wunsch). */
export async function demo(): Promise<{ ov: Overview; details: Map<string, StockData> }> {
  const snap = await new DemoProvider().load();
  const details = new Map(snap.stocks.map(s => [s.instrument.symbol, s]));
  const stocks = snap.stocks.map(s => toOv(s, s.instrument.market === 'DE' ? 'DAX' : s.instrument.market === 'US' ? 'USA' : s.instrument.market === 'ASIA' ? 'Asien' : 'Europa'));
  const idx = (n: string, f: number) => { const sp = Array.from({ length: 30 }, (_, i) => 100 * f + Math.sin(i / 4 + f) * 2 * f + i * 0.1 * f); return { s: n, n, last: sp[29], prev: sp[28], d1: (sp[29] / sp[28] - 1) * 100, sp }; };
  return { ov: { generatedAt: snap.generatedAt, source: 'demo', indices: [idx('DAX', 1.3), idx('S&P 500', 0.9), idx('Nikkei 225', 1.1)], stocks }, details };
}

export const newsTone = (s: OvStock) => overallTone(s.news.map(n => scoreHeadline({ title: n.t, source: n.src, date: n.d })));

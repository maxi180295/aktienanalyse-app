// Zusatzfunktionen: Kursalarme, Musterdepot, Statistik für Detailseite.
import type { Candle } from '../core/types';
import { store } from './store';

// ---------- Kursalarme ----------
export interface Alarm { id: string; s: string; n: string; price: number; dir: 'über' | 'unter'; cur: string; done?: string }
export const alarms = {
  list: store.get<Alarm[]>('alarms', []),
  save() { store.set('alarms', this.list); },
  add(a: Omit<Alarm, 'id'>) { this.list.push({ ...a, id: Math.random().toString(36).slice(2) }); this.save(); },
  remove(id: string) { this.list = this.list.filter(a => a.id !== id); this.save(); },
  /** Prüft Alarme gegen aktuelle Kurse; gibt neu ausgelöste zurück. */
  check(price: (s: string) => number | undefined): Alarm[] {
    const hit: Alarm[] = [];
    for (const a of this.list) {
      if (a.done) continue;
      const p = price(a.s);
      if (p === undefined) continue;
      if ((a.dir === 'über' && p >= a.price) || (a.dir === 'unter' && p <= a.price)) { a.done = new Date().toISOString(); hit.push(a); }
    }
    if (hit.length) this.save();
    return hit;
  },
};

// ---------- Musterdepot ----------
export interface Tx { t: string; s: string; n: string; side: 'Kauf' | 'Verkauf'; qty: number; eur: number }
export interface Depot { start: number; cash: number; pos: Record<string, { qty: number; cost: number; n: string; cur: string }>; tx: Tx[] }
const fresh = (): Depot => ({ start: 10000, cash: 10000, pos: {}, tx: [] });
export const depot = {
  d: store.get<Depot>('depot', fresh()),
  save() { store.set('depot', this.d); },
  reset(start = 10000) { this.d = { ...fresh(), start, cash: start }; this.save(); },
  buy(s: string, n: string, cur: string, qty: number, priceEur: number): string | null {
    const cost = qty * priceEur;
    if (!(qty > 0)) return 'Bitte eine Stückzahl größer 0 eingeben.';
    if (cost > this.d.cash + 1e-6) return `Nicht genug Spielgeld: verfügbar ${this.d.cash.toFixed(2)} €.`;
    const p = this.d.pos[s] ?? { qty: 0, cost: 0, n, cur };
    p.qty += qty; p.cost += cost; this.d.pos[s] = p;
    this.d.cash -= cost;
    this.d.tx.unshift({ t: new Date().toISOString(), s, n, side: 'Kauf', qty, eur: cost });
    this.save(); return null;
  },
  sell(s: string, qty: number, priceEur: number): string | null {
    const p = this.d.pos[s];
    if (!p || !(qty > 0) || qty > p.qty + 1e-9) return 'So viele Stücke sind nicht im Depot.';
    const share = qty / p.qty;
    p.cost -= p.cost * share; p.qty -= qty;
    if (p.qty < 1e-9) delete this.d.pos[s];
    this.d.cash += qty * priceEur;
    this.d.tx.unshift({ t: new Date().toISOString(), s, n: p.n, side: 'Verkauf', qty, eur: qty * priceEur });
    this.save(); return null;
  },
};

// ---------- Statistik ----------
/** Monatsrenditen der letzten n Monate (Schlusskurs Monatsende gegen Vormonat). */
export function monthlyReturns(c: Candle[], n = 12): { m: string; r: number }[] {
  const lastOf = new Map<string, number>();
  for (const x of c) lastOf.set(x.date.slice(0, 7), x.close);
  const months = [...lastOf.keys()].sort();
  const out: { m: string; r: number }[] = [];
  for (let i = 1; i < months.length; i++) out.push({ m: months[i], r: (lastOf.get(months[i])! / lastOf.get(months[i - 1])! - 1) * 100 });
  return out.slice(-n);
}

/**
 * Statistische Spanne für die nächsten `days` Handelstage aus Trend und Schwankung des letzten Jahres.
 * Der Trend wird halbiert (vorsichtig), Bänder = 1 und 2 Standardabweichungen. KEINE Vorhersage.
 */
export function projection(closes: number[], days = 63) {
  const v = closes.slice(-253);
  const r: number[] = [];
  for (let i = 1; i < v.length; i++) r.push(Math.log(v[i] / v[i - 1]));
  const mean = r.reduce((a, b) => a + b, 0) / (r.length || 1);
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, r.length - 1));
  const mu = mean * 0.5;
  const last = closes[closes.length - 1];
  const pts = Array.from({ length: days + 1 }, (_, t) => {
    const m = last * Math.exp(mu * t), s = sd * Math.sqrt(t);
    return { mid: m, lo1: m * Math.exp(-s), hi1: m * Math.exp(s), lo2: m * Math.exp(-2 * s), hi2: m * Math.exp(2 * s) };
  });
  return { pts, end: pts[days] };
}

// Kompakte Übersicht über ALLE Werte (für Suche, Top-Listen, Heatmap, Mouse-Over).
// Wird vom Daten-Skript erzeugt; Details je Aktie liegen in s/<SYMBOL>.json.
import type { Market, Tone } from '../core/types';

export interface OvNews { t: string; src: string; d: string; u?: string; tone: Tone }
export interface OvStock {
  s: string; n: string; g: string[]; mk: Market; cur: string; sec: string; kind: 'Aktie' | 'ETF';
  last: number; prev: number; d1: number; w1: number; m1: number; y1: number;
  sp: number[];        // Schlusskurse der letzten ~30 Handelstage
  id?: number[];       // Tagesverlauf (Intraday), falls vorhanden
  sig: number; sl: string; risk: number; tr: string;
  news: OvNews[];
}
export interface OvIndex { s: string; n: string; last: number; prev: number; d1: number; sp: number[]; id?: number[] }
export interface Overview { generatedAt: string; liveAt?: string; source: string; indices: OvIndex[]; stocks: OvStock[] }

/** live.json: alle 15 Minuten. q[symbol] = [letzter Kurs, Vortagesschluss, Tagesverlauf] */
export interface Live { at: string; q: Record<string, [number, number, number[]]>; fx?: Record<string, number> }

export function applyLive(ov: Overview, live: Live | null): Overview {
  if (!live) return ov;
  const upd = <T extends { s: string; last: number; prev: number; d1: number; id?: number[] }>(x: T) => {
    const q = live.q[x.s];
    if (!q || !q[0]) return x;
    const [last, prev, id] = q;
    const p = prev || x.prev;
    return { ...x, last, prev: p, d1: p ? (last / p - 1) * 100 : x.d1, id: id?.length ? id : x.id };
  };
  return { ...ov, liveAt: live.at, indices: ov.indices.map(upd), stocks: ov.stocks.map(upd) };
}

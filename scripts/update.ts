// Datenabruf für die App (läuft in GitHub Actions).
//   tsx scripts/update.ts full <ordner>  → komplette Tagesdaten: Historie, News, Analyse für alle Werte
//   tsx scripts/update.ts live <ordner>  → nur aktuelle Kurse + Tagesverlauf (alle 15 Minuten)
// Quellen: Yahoo Finance (Kurse), Google News RSS + Yahoo (Schlagzeilen), Wikipedia (S&P 500 / Nasdaq-100).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { analyze } from '../src/core/analysis';
import type { StockData, NewsItem, Market } from '../src/core/types';
import type { Overview, OvStock, OvIndex, Live } from '../src/data/overview';
import { FX, GROUPS, INDICES, SECTORS, wikiUS } from './lists';

const [mode = 'full', dir = 'daten'] = process.argv.slice(2);
const UA = { 'User-Agent': 'Mozilla/5.0 (aktienanalyse-prototyp)' };
const ymd = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const r2 = (x: number) => Math.round(x * 100) / 100;
const fname = (s: string) => s.replace(/[^A-Za-z0-9.-]/g, '_') + '.json';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

async function getJson(url: string, tries = 3): Promise<any> {
  for (let t = 0; t < tries; t++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (r.status === 429) { await sleep(2000 * (t + 1)); continue; }
      return await r.json();
    } catch { await sleep(800); }
  }
  return null;
}

async function chart(sym: string, range: string, interval: string) {
  const j = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}${range === '15mo' ? '&events=div' : ''}`);
  return j?.chart?.result?.[0] ?? null;
}

async function yahooNews(q: string): Promise<NewsItem[]> {
  const j = await getJson(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=6`, 1);
  return (j?.news ?? []).map((n: any) => ({ title: n.title, source: n.publisher, date: ymd(n.providerPublishTime), url: n.link }));
}

async function googleNews(name: string): Promise<NewsItem[]> {
  try {
    const u = `https://news.google.com/rss/search?q=${encodeURIComponent(`"${name}" Aktie when:7d`)}&hl=de&gl=DE&ceid=DE:de`;
    const xml = await (await fetch(u, { headers: UA })).text();
    const dec = (t: string) => t.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6).map(([, it]) => {
      const g = (tag: string) => dec((it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) ?? [])[1] ?? '');
      const source = g('source');
      let title = g('title');
      if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
      const d = new Date(g('pubDate'));
      return { title, source: source || 'Google News', date: isNaN(+d) ? '' : d.toISOString().slice(0, 10), url: g('link') };
    }).filter(n => n.title);
  } catch { return []; }
}

const titleCase = (n: string) => n.length > 5 && n === n.toUpperCase() && /[A-Z]{3}/.test(n)
  ? n.toLowerCase().replace(/(^|[\s\-./(])([a-zäöü])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bAg\b/g, 'AG').replace(/\bSe\b/g, 'SE')
  : n;
const shortName = (n: string) => titleCase(shortName0(n));
const shortName0 = (n: string) => n.replace(/\s+(AG|SE|S\.A\.|SA|N\.V\.|NV|plc|PLC|Inc\.?|Corporation|Corp\.?|Co\.,? Ltd\.?|Ltd\.?|Limited|Holdings?|Group|& Co\. KGaA|KGaA|GmbH)\b.*$/i, '').replace(/,\s*$/, '').trim() || n;

async function full() {
  type Entry = { symbol: string; groups: Set<string>; market: Market; name?: string; sector?: string };
  const map = new Map<string, Entry>();
  const add = (symbol: string, group: string, market: Market, name?: string, sector?: string) => {
    const e = map.get(symbol) ?? { symbol, groups: new Set(), market, name, sector };
    e.groups.add(group); e.name ??= name; if (sector) e.sector = sector; map.set(symbol, e);
  };
  for (const g of GROUPS) for (const s of g.symbols) add(s, g.name, g.market);
  const us = await wikiUS();
  console.log(`Wikipedia: ${us.length} US-Einträge`);
  for (const u of us) add(u.symbol, u.group, 'US', u.name, u.sector);

  await mkdir(`${dir}/s`, { recursive: true });
  const entries = [...map.values()];
  let ok = 0;
  const stocks = (await pool(entries, 6, async (e): Promise<OvStock | null> => {
    const r = await chart(e.symbol, '15mo', '1d');
    if (!r?.timestamp) { console.warn('✗', e.symbol); return null; }
    const q = r.indicators.quote[0];
    const candles = r.timestamp.map((t: number, i: number) => ({ date: ymd(t), close: q.close[i] })).filter((c: any) => c.close != null).map((c: any) => ({ ...c, close: r2(c.close) }));
    if (candles.length < 60) return null;
    const meta = r.meta;
    const name = shortName(e.name ?? meta.shortName ?? meta.longName ?? e.symbol);
    const last = candles.at(-1).close;
    const divs: any[] = Object.values(r.events?.dividends ?? {});
    const divSum = divs.filter(d => d.date > Date.now() / 1000 - 365 * 864e2).reduce((s, d) => s + d.amount, 0);
    const kind = meta.instrumentType === 'ETF' || /ETF/i.test(meta.longName ?? '') ? 'ETF' : 'Aktie';
    const news = await newsFor(e.symbol, name);
    const data: StockData = {
      instrument: { symbol: e.symbol, name, market: e.market, currency: meta.currency, sector: SECTORS[e.symbol] ?? e.sector ?? '', kind, dividendYield: divSum ? Math.round(divSum / last * 1000) / 10 : undefined },
      candles, news,
    };
    const a = analyze(data);
    await writeFile(`${dir}/s/${fname(e.symbol)}`, JSON.stringify(data));
    if (++ok % 50 === 0) console.log(`… ${ok} Werte`);
    const m = a.metrics;
    return {
      s: e.symbol, n: name, g: [...e.groups], mk: e.market, cur: meta.currency, sec: data.instrument.sector, kind,
      last, prev: candles.at(-2).close, d1: r2(m.change1d), w1: r2(m.change1w), m1: r2(m.change1m), y1: r2(m.change1y),
      sp: candles.slice(-30).map((c: any) => c.close), sig: a.signal.score, sl: a.signal.label, risk: a.risk.level, tr: a.trend.label,
      news: a.news.slice(0, 3).map(n => ({ t: n.title, src: n.source, d: n.date, u: n.url, tone: n.tone })),
    };
  })).filter((x): x is OvStock => !!x);

  const indices = (await pool(INDICES, 3, async ([s, n]): Promise<OvIndex | null> => {
    const r = await chart(s, '3mo', '1d');
    const c = (r?.indicators?.quote?.[0]?.close ?? []).filter((x: number | null) => x != null).map(r2);
    if (c.length < 2) return null;
    return { s, n, last: c.at(-1), prev: c.at(-2), d1: r2((c.at(-1) / c.at(-2) - 1) * 100), sp: c.slice(-30) };
  })).filter((x): x is OvIndex => !!x);

  const ov: Overview = { generatedAt: new Date().toISOString(), source: 'Yahoo Finance', indices, stocks };
  await writeFile(`${dir}/overview.json`, JSON.stringify(ov));
  console.log(`Gespeichert: ${stocks.length} Werte, ${indices.length} Indizes`);
  await live(ov);
}

async function newsFor(sym: string, name: string): Promise<NewsItem[]> {
  const all = [...await googleNews(name), ...await yahooNews(sym)];
  const seen = new Set<string>();
  return all.filter(n => { const k = n.title.toLowerCase().slice(0, 60); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
}

async function live(ov?: Overview) {
  if (!ov) {
    if (!existsSync(`${dir}/overview.json`)) return full();
    ov = JSON.parse(await readFile(`${dir}/overview.json`, 'utf8')) as Overview;
  }
  const syms = [...ov.indices.map(i => i.s), ...ov.stocks.map(s => s.s)];
  const q: Live['q'] = {};
  await pool(syms, 8, async s => {
    const r = await chart(s, '1d', '5m');
    if (!r?.meta) return;
    const closes = (r.indicators?.quote?.[0]?.close ?? []).filter((x: number | null) => x != null).map(r2);
    const last = r.meta.regularMarketPrice ?? closes.at(-1);
    const prev = r.meta.chartPreviousClose ?? r.meta.previousClose;
    const id = closes.filter((_: number, i: number) => i % 3 === 0 || i === closes.length - 1);
    if (last) q[s] = [r2(last), r2(prev ?? 0), id];
  });
  const fx: Record<string, number> = { EUR: 1 };
  await pool(FX, 4, async ([s, cur]) => {
    const r = await chart(s, '1d', '1d');
    const rate = r?.meta?.regularMarketPrice;
    if (rate) fx[cur] = 1 / rate;   // EUR je 1 Einheit der Währung
  });
  const l: Live = { at: new Date().toISOString(), q, fx };
  await writeFile(`${dir}/live.json`, JSON.stringify(l));
  console.log(`Live: ${Object.keys(q).length} von ${syms.length} Kursen`);
}

await mkdir(dir, { recursive: true });
await (mode === 'live' ? live() : full());

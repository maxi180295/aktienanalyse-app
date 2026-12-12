#!/usr/bin/env node
// Lädt Tageskurse (ca. 15 Monate) und Schlagzeilen aus Yahoo Finance und schreibt public/data.json.
// Kostenlos, ohne API-Schlüssel. Gedacht für einen täglichen Lauf (GitHub Action, siehe .github/workflows).
// Aufruf: node scripts/fetch-data.mjs [Ausgabedatei]
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const out = process.argv[2] ?? 'public/data.json';
const UA = { 'User-Agent': 'Mozilla/5.0 (aktienanalyse-prototyp)' };

// Gleiche Liste wie src/data/universe.ts (ohne Demo-Startwerte).
const LIST = [
  ['EUNL.DE', 'iShares Core MSCI World ETF', 'EU', 'Welt-ETF', 'ETF'],
  ['SAP.DE', 'SAP', 'DE', 'Software'], ['SIE.DE', 'Siemens', 'DE', 'Industrie'], ['ALV.DE', 'Allianz', 'DE', 'Versicherung'],
  ['DTE.DE', 'Deutsche Telekom', 'DE', 'Telekommunikation'], ['RHM.DE', 'Rheinmetall', 'DE', 'Rüstung'],
  ['ASML.AS', 'ASML', 'EU', 'Halbleiter'], ['MC.PA', 'LVMH', 'EU', 'Luxusgüter'], ['NOVO-B.CO', 'Novo Nordisk', 'EU', 'Pharma'],
  ['AAPL', 'Apple', 'US', 'Technologie'], ['MSFT', 'Microsoft', 'US', 'Software'], ['NVDA', 'NVIDIA', 'US', 'Halbleiter'],
  ['AMZN', 'Amazon', 'US', 'Handel & Cloud'], ['KO', 'Coca-Cola', 'US', 'Getränke'],
  ['7203.T', 'Toyota', 'ASIA', 'Auto'], ['2330.TW', 'TSMC', 'ASIA', 'Halbleiter'], ['9988.HK', 'Alibaba', 'ASIA', 'Handel & Cloud'],
];

const ymd = t => new Date(t * 1000).toISOString().slice(0, 10);

async function chart(sym) {
  const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=15mo&interval=1d&events=div`;
  const j = await (await fetch(u, { headers: UA })).json();
  const r = j?.chart?.result?.[0];
  if (!r) throw new Error(j?.chart?.error?.description ?? 'keine Daten');
  const q = r.indicators.quote[0];
  const candles = r.timestamp.map((t, i) => ({ date: ymd(t), close: q.close[i], volume: q.volume[i] }))
    .filter(c => c.close != null).map(c => ({ ...c, close: Math.round(c.close * 100) / 100 }));
  const divs = Object.values(r.events?.dividends ?? {});
  const yearAgo = Date.now() / 1000 - 365 * 864e2;
  const divSum = divs.filter(d => d.date > yearAgo).reduce((s, d) => s + d.amount, 0);
  const last = candles.at(-1)?.close;
  return { candles, currency: r.meta.currency, dividendYield: divSum && last ? Math.round(divSum / last * 1000) / 10 : undefined };
}

async function news(sym, name) {
  try {
    const u = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(sym)}&quotesCount=0&newsCount=6`;
    const j = await (await fetch(u, { headers: UA })).json();
    return (j.news ?? []).map(n => ({ title: n.title, source: n.publisher, date: ymd(n.providerPublishTime), url: n.link }));
  } catch { console.warn('  News fehlgeschlagen für', name); return []; }
}

const stocks = [];
for (const [symbol, name, market, sector, kind = 'Aktie'] of LIST) {
  try {
    const c = await chart(symbol);
    const n = await news(symbol, name);
    stocks.push({ instrument: { symbol, name, market, currency: c.currency, sector, kind, dividendYield: c.dividendYield }, candles: c.candles, news: n });
    console.log(`✓ ${symbol}: ${c.candles.length} Kurse, ${n.length} News`);
  } catch (e) { console.warn(`✗ ${symbol}: ${e.message}`); }
  await new Promise(r => setTimeout(r, 400)); // freundlich zur Quelle
}
if (!stocks.length) { console.error('Keine Daten geladen.'); process.exit(1); }
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify({ generatedAt: new Date().toISOString(), source: 'Yahoo Finance', stocks }));
console.log(`Gespeichert: ${out} (${stocks.length} Werte)`);

import './ui/style.css';
import type { Analysis, Report, StockData } from './core/types';
import { analyze, fmtPct } from './core/analysis';
import type { StockContext, TextEngine } from './core/engine';
import { ClaudeEngine } from './core/engine';
import { RuleEngine } from './core/rule-engine';
import type { Live, Overview, OvStock } from './data/overview';
import { applyLive } from './data/overview';
import { demo, loadLive, loadOverview, loadStock, mergeLive, newsTone, toOv } from './data/remote';
import { validate } from './data/provider';
import { store } from './ui/store';
import { FinnhubLive, usSymbol } from './data/finnhub';

// ---------- Zustand ----------
const engines: TextEngine[] = [new RuleEngine(), new ClaudeEngine()];
let engine: TextEngine = engines[0];
let base: Overview | null = null;      // Tagesdaten
let live: Live | null = null;          // Kurse alle 15 Minuten
let ov: Overview | null = null;        // Tagesdaten + Live
let bySym = new Map<string, OvStock>();
let preview = false;
let demoDetails = new Map<string, StockData>();
const details = new Map<string, StockData>();
let watch: string[] = store.get('watchlist', ['EUNL.DE', 'SAP.DE', 'ALV.DE', 'SIE.DE', 'ASML.AS', 'AAPL', 'NVDA', '7203.T']);
let range = store.get('range', 126);
let heatGroup = store.get('heat', 'DAX');
let topMode = store.get('top', 'up');
const chats = new Map<string, { me: boolean; text: string }[]>();
let fhKey: string = store.get('finnhub', '');
let fh: FinnhubLive | null = null;
const ticks = new Map<string, { p: number; t: number }>();   // Sekunden-Kurse (US)

const app = document.getElementById('app')!;
const dlg = document.getElementById('dlg')!;
const tip = document.getElementById('tip')!;

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const key = (sym: string) => 'a-' + sym.replace(/[^A-Za-z0-9]+/g, '-');
const symOfKey = (k: string) => ov?.stocks.find(s => key(s.s) === k)?.s;
const num = (x: number, d = 2) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const px = (x: number) => num(x, x >= 1000 ? 0 : 2);
const cls = (x: number) => (x > 0.05 ? 'up' : x < -0.05 ? 'down' : '');
const riskBar = (l: number) => `<span class="risk" title="Risiko ${l} von 5" aria-label="Risiko ${l} von 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= l ? 'f' : ''}"></i>`).join('')}</span>`;
const SIG_COL: Record<string, string> = { 'Kaufen': 'var(--buy)', 'Eher kaufen': 'var(--buy2)', 'Halten': 'var(--hold)', 'Eher verkaufen': 'var(--sell2)', 'Verkaufen': 'var(--sell)' };
const pill = (l: string) => `<span class="pill" style="--c:${SIG_COL[l] ?? 'var(--hold)'}">${esc(l)}</span>`;
const timeStr = (iso?: string) => iso ? new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–';

function path(v: number[], w: number, h: number, pad = 2) {
  if (v.length < 2) return '';
  const min = Math.min(...v), max = Math.max(...v);
  const sx = (w - pad * 2) / (v.length - 1), sy = (h - pad * 2) / (max - min || 1);
  return v.map((y, i) => `${i ? 'L' : 'M'}${(pad + i * sx).toFixed(1)},${(h - pad - (y - min) * sy).toFixed(1)}`).join('');
}
/** Kleine Kurslinie als fertiges SVG (skaliert per CSS). */
function spark(v: number[], w = 120, h = 36, ref?: number) {
  if (!v || v.length < 2) return '<svg class="sp"></svg>';
  const up = v[v.length - 1] >= (ref ?? v[0]);
  return `<svg class="sp" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${path(v, w, h)}" fill="none" stroke="${up ? 'var(--up)' : 'var(--down)'}" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>`;
}

// ---------- Daten ----------
function setOverview(o: Overview, l: Live | null) {
  base = o; live = l;
  ov = applyLive(o, l);
  bySym = new Map(ov.stocks.map(s => [s.s, s]));
  for (const [sym, x] of ticks) applyTick(sym, x.p);
  preview = o.source === 'demo';
  document.getElementById('banner')!.hidden = !preview;
  document.getElementById('src')!.textContent = preview
    ? 'Datenquelle: erfundene Beispieldaten (Vorschau).'
    : `Datenquelle: ${o.source}, Google News. Tagesdaten vom ${new Date(o.generatedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}, Kurse Stand ${timeStr(ov.liveAt)} (alle 15 Minuten, von der Börse teils verzögert).`;
}

async function start() {
  try {
    const [o, l] = await Promise.all([loadOverview(), loadLive()]);
    setOverview(o, l);
    await route();
    startLive();
    setInterval(refresh, 60_000);
  } catch (e) {
    console.warn(e);
    noData();
  }
}

async function refresh() {
  if (preview || !base || document.hidden) return;
  const l = await loadLive();
  if (!l || l.at === live?.at) return;
  setOverview(base, l);
  const active = document.activeElement;
  if (!tip.hidden || (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA'))) { updateTimes(); return; }
  const y = scrollY; await route(); scrollTo(0, y);
}
const updateTimes = () => document.querySelectorAll('[data-time]').forEach(e => e.textContent = timeStr(ov?.liveAt));

function noData() {
  app.innerHTML = `<section class="hero"><div class="wrap narrow">
    <h1>Noch keine echten Kursdaten erreichbar</h1>
    <p>Die App lädt echte Kurse und Schlagzeilen (Yahoo Finance, Google News), die werktags alle 15 Minuten auf GitHub aktualisiert werden. Hier konnten sie nicht geladen werden, zum Beispiel weil diese Vorschau keine Daten aus dem Internet laden darf.</p>
    <p>Zur echten App: <a href="https://maxi180295.github.io/aktienanalyse-app/" target="_blank" rel="noopener">maxi180295.github.io/aktienanalyse-app</a></p>
    <div class="acts"><button id="pv">Oberfläche mit Beispieldaten ansehen</button></div>
  </div></section>`;
  document.getElementById('pv')!.onclick = async () => { const d = await demo(); demoDetails = d.details; setOverview(d.ov, null); route(); };
}

async function getStock(sym: string): Promise<StockData> {
  if (preview || demoDetails.has(sym)) return demoDetails.get(sym)!;
  let d = details.get(sym);
  if (!d) { d = await loadStock(sym); details.set(sym, d); }
  return mergeLive(d, live);
}

// ---------- Sekunden-Live (Finnhub, US) ----------
function applyTick(sym: string, p: number) {
  const s = bySym.get(sym);
  if (!s) return;
  s.last = p; s.d1 = s.prev ? (p / s.prev - 1) * 100 : s.d1;
}
function onTrade(fsym: string, p: number, t: number) {
  const sym = fsym.replace('.', '-');
  ticks.set(sym, { p, t });
  const before = bySym.get(sym)?.last;
  applyTick(sym, p);
  const s = bySym.get(sym);
  if (!s) return;
  document.querySelectorAll<HTMLElement>(`[data-lp="${CSS.escape(sym)}"]`).forEach(e => {
    e.textContent = px(p);
    if (before !== undefined && before !== p) { e.classList.remove('fu', 'fd'); void e.offsetWidth; e.classList.add(p > before ? 'fu' : 'fd'); }
  });
  document.querySelectorAll<HTMLElement>(`[data-lc="${CSS.escape(sym)}"]`).forEach(e => { e.textContent = fmtPct(s.d1); e.className = cls(s.d1); });
}
function startLive() {
  fh?.stop(); fh = null;
  const dot = document.getElementById('livedot')!;
  if (!fhKey) { dot.hidden = true; return; }
  fh = new FinnhubLive(fhKey, onTrade);
  fh.onStatus = st => { dot.hidden = st === 'aus'; dot.dataset.st = st; dot.textContent = st === 'live' ? 'US live' : st === 'fehler' ? 'Live: Schlüssel prüfen' : 'Live verbindet …'; const e = document.getElementById('fhst'); if (e) e.textContent = dot.textContent; };
  fh.start();
  liveWatch();
}
/** Abonniert die US-Werte, die gerade sichtbar sind (plus Watchlist). */
function liveWatch() {
  if (!fh) return;
  const shown = [...document.querySelectorAll<HTMLElement>('[data-lp]')].map(e => e.dataset.lp!);
  const syms = [...new Set([...shown, ...watch])].map(usSymbol).filter((x): x is string => !!x);
  fh.watch(syms);
}

// ---------- Routing ----------
async function route() {
  hideTip();
  if (!ov) return noData();
  const h = location.hash.slice(1) || 'markt';
  document.querySelectorAll<HTMLAnchorElement>('nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === h || (h.startsWith('a-') && a.dataset.nav === 'markt')));
  if (h.startsWith('a-')) { const s = symOfKey(h); if (s) { await detail(s); return liveWatch(); } }
  if (h === 'alle') allStocks();
  else if (h === 'einstellungen') settings();
  else await market();
  liveWatch();
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

// ---------- Suche ----------
function searchHtml(id = 'q') {
  return `<div class="search" role="search"><input id="${id}" type="search" placeholder="Aktie suchen: Name oder Kürzel, z. B. Siemens, AAPL" autocomplete="off" aria-label="Aktie suchen" aria-controls="${id}-res"><div class="res" id="${id}-res" hidden></div></div>`;
}
function find(q: string, limit = 12): OvStock[] {
  const s = q.trim().toLowerCase();
  if (!s || !ov) return [];
  const score = (x: OvStock) => {
    const n = x.n.toLowerCase(), sy = x.s.toLowerCase();
    return sy === s ? 0 : sy.startsWith(s) ? 1 : n.startsWith(s) ? 2 : n.includes(s) ? 3 : sy.includes(s) ? 4 : x.sec.toLowerCase().includes(s) ? 5 : 9;
  };
  return ov.stocks.map(x => [score(x), x] as const).filter(([sc]) => sc < 9).sort((a, b) => a[0] - b[0] || a[1].n.localeCompare(b[1].n)).slice(0, limit).map(([, x]) => x);
}
function bindSearch(id = 'q') {
  const inp = document.getElementById(id) as HTMLInputElement, res = document.getElementById(id + '-res')!;
  const show = () => {
    const r = find(inp.value);
    res.hidden = !inp.value.trim();
    res.innerHTML = r.length ? r.map(x => `<a class="hit" href="#${key(x.s)}" data-sym="${esc(x.s)}">
      <span class="hn"><b>${esc(x.n)}</b><small>${esc(x.s)} · ${esc(x.g[0] ?? '')}</small></span>
      ${spark(x.id?.length ? x.id : x.sp.slice(-22), 80, 26, x.id?.length ? x.prev : undefined)}
      <span class="num"><b>${px(x.last)}</b><small class="${cls(x.d1)}">${fmtPct(x.d1)}</small></span></a>`).join('')
      : `<p class="mute pad">Nichts gefunden. Verfügbar sind ${ov!.stocks.length} Werte aus DAX, MDAX, Europa, USA und Asien.</p>`;
  };
  inp.oninput = show;
  inp.onkeydown = e => { if (e.key === 'Enter') { const f = find(inp.value, 1)[0]; if (f) location.hash = key(f.s); } if (e.key === 'Escape') { inp.value = ''; show(); } };
  inp.onblur = () => setTimeout(() => { res.hidden = true; }, 200);
  inp.onfocus = show;
}

// ---------- Markt (Startseite) ----------
async function market() {
  const o = ov!;
  const w = watch.map(s => bySym.get(s)).filter((x): x is OvStock => !!x);
  const b = await engine.briefing(w.map(x => ({ name: x.n, d1: x.d1, risk: x.risk, sig: x.sig, sl: x.sl, newsTone: newsTone(x) })), o.indices.map(i => ({ n: i.n, d1: i.d1 })));
  const stocks = o.stocks.filter(s => s.kind !== 'ETF');
  const dir = topMode === 'up' ? 1 : -1;
  const by = (f: (s: OvStock) => number) => [...stocks].sort((a, b) => dir * (f(b) - f(a))).slice(0, 5);
  const groups = [...new Set(o.stocks.flatMap(s => s.g))];
  if (!groups.includes(heatGroup)) heatGroup = groups[0];
  const heat = o.stocks.filter(s => s.g.includes(heatGroup)).sort((a, b) => b.d1 - a.d1);
  const adv = stocks.filter(s => s.d1 > 0).length;
  const today = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

  app.innerHTML = `
  <section class="hero"><div class="wrap">
    <div class="date">${esc(today)} · Kurse Stand <span data-time>${timeStr(o.liveAt)}</span> Uhr</div>
    <h1>${esc(b.headline)}</h1>
    ${searchHtml()}
    <div class="idx">${o.indices.map(i => `<div class="it"><span class="in">${esc(i.n)}</span><b>${px(i.last)}</b><span class="${cls(i.d1)} chg">${fmtPct(i.d1)}</span>${spark(i.id?.length ? i.id : i.sp, 120, 34, i.id?.length ? i.prev : undefined)}<small>${i.id?.length ? 'Tagesverlauf' : '30 Tage'}</small></div>`).join('')}</div>
    <div class="breadth"><span>${adv} von ${stocks.length} Aktien heute im Plus</span><div class="bb"><i style="width:${(adv / (stocks.length || 1) * 100).toFixed(1)}%"></i></div></div>
  </div></section>

  <section class="sec"><div class="wrap">
    <div class="head"><h2>Top-Listen</h2>
      <div class="seg" role="group" aria-label="Gewinner oder Verlierer"><button data-top="up" class="${topMode === 'up' ? 'on' : ''}">Gewinner</button><button data-top="down" class="${topMode === 'down' ? 'on' : ''}">Verlierer</button></div></div>
    <div class="two">
      ${topPanel(topMode === 'up' ? 'Top 5 heute' : 'Schwächste 5 heute', by(s => s.d1), s => s.d1)}
      ${topPanel(topMode === 'up' ? 'Top 5 seit einem Monat' : 'Schwächste 5 seit einem Monat', by(s => s.m1), s => s.m1)}
    </div>
  </div></section>

  <section class="sec alt"><div class="wrap">
    <div class="head"><h2>Heatmap: ${esc(heatGroup)} heute</h2><a href="#alle" class="lnk">Alle ${o.stocks.length} Werte als Liste →</a></div>
    <div class="chips" role="group" aria-label="Index wählen">${groups.map(g => `<button data-heat="${esc(g)}" class="${g === heatGroup ? 'on' : ''}">${esc(g)}</button>`).join('')}</div>
    <div class="heat">${heat.map(s => `<a href="#${key(s.s)}" data-sym="${esc(s.s)}" style="background:${heatCol(s.d1)}"><b>${esc(s.n)}</b><span>${fmtPct(s.d1)}</span></a>`).join('')}</div>
    <div class="legend"><span>−3 %</span><i></i><span>+3 %</span></div>
  </div></section>

  <section class="sec"><div class="wrap">
    <div class="head"><h2>Deine Watchlist</h2><button id="add" class="pri">Werte bearbeiten</button></div>
    <div class="split2">
      <div class="cards">${w.map(cardHtml).join('') || '<p class="mute">Noch keine Werte. Füge welche hinzu.</p>'}</div>
      <aside class="panel"><h3>Signale deiner Watchlist</h3>${w.length ? signalBars(w) : ''}<div class="brief">${b.paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}</div></aside>
    </div>
  </div></section>`;

  bindSearch();
  document.getElementById('add')!.onclick = openAdd;
  app.querySelectorAll<HTMLButtonElement>('[data-heat]').forEach(x => x.onclick = () => { heatGroup = x.dataset.heat!; store.set('heat', heatGroup); market(); });
  app.querySelectorAll<HTMLButtonElement>('[data-top]').forEach(x => x.onclick = () => { topMode = x.dataset.top!; store.set('top', topMode); market(); });
}

function heatCol(d: number) {
  const t = Math.max(-1, Math.min(1, d / 3));
  return t >= 0 ? `color-mix(in srgb, var(--up) ${Math.round(14 + t * 76)}%, var(--card))` : `color-mix(in srgb, var(--down) ${Math.round(14 - t * 76)}%, var(--card))`;
}

function topPanel(title: string, list: OvStock[], f: (s: OvStock) => number) {
  const max = Math.max(...list.map(s => Math.abs(f(s))), 0.01);
  return `<div class="card"><h3>${esc(title)}</h3><ol class="toplist">${list.map((s, i) => `<li><a href="#${key(s.s)}" data-sym="${esc(s.s)}">
    <span class="rk">${i + 1}</span><span class="tn"><b>${esc(s.n)}</b><small>${esc(s.s)} · ${esc(s.g[0] ?? '')}</small></span>
    <span class="tb"><i style="width:${(Math.abs(f(s)) / max * 100).toFixed(1)}%;background:${f(s) >= 0 ? 'var(--up)' : 'var(--down)'}"></i></span>
    <span class="num ${cls(f(s))}"><b>${fmtPct(f(s))}</b></span></a></li>`).join('')}</ol></div>`;
}

function cardHtml(s: OvStock) {
  const intraday = s.id && s.id.length > 3;
  return `<a class="sc" href="#${key(s.s)}" data-sym="${esc(s.s)}" style="--c:${SIG_COL[s.sl]}">
    <div class="sct"><span><b>${esc(s.n)}</b><small>${esc(s.s)}${s.sec ? ' · ' + esc(s.sec) : ''}</small></span>${pill(s.sl)}</div>
    <div class="scm"><span class="px"><span data-lp="${esc(s.s)}">${px(s.last)}</span> <small>${esc(s.cur)}</small></span><span class="${cls(s.d1)}" data-lc="${esc(s.s)}">${fmtPct(s.d1)}</span></div>
    ${spark(intraday ? s.id! : s.sp, 240, 44, intraday ? s.prev : undefined)}
    <div class="scf"><span>${intraday ? 'Tagesverlauf' : '30 Tage'} · 1 Monat ${fmtPct(s.m1)}</span><span>Risiko ${riskBar(s.risk)}</span></div>
  </a>`;
}

function signalBars(list: OvStock[]) {
  const rows = [...list].sort((x, y) => y.sig - x.sig);
  return `<div class="sbars">${rows.map(s => {
    const w = Math.abs(s.sig) / 2;
    return `<a class="sb" href="#${key(s.s)}" data-sym="${esc(s.s)}"><span class="sbn">${esc(s.n)}</span>
      <span class="sbt"><i style="${s.sig >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${Math.max(w, 1)}%;background:${SIG_COL[s.sl]}"></i></span>
      <span class="sbl">${esc(s.sl)}</span></a>`;
  }).join('')}<div class="sbx"><span></span><span>← Verkaufen</span><span>Kaufen →</span><span></span></div></div>`;
}

// ---------- Alle Werte ----------
let allSort: keyof OvStock = 'd1', allDir = -1, allGroup = 'Alle', allPage = 0;
function allStocks() {
  const o = ov!;
  const groups = ['Alle', ...new Set(o.stocks.flatMap(s => s.g))];
  const list = o.stocks.filter(s => allGroup === 'Alle' || s.g.includes(allGroup))
    .sort((a, b) => { const x = a[allSort], y = b[allSort]; return allDir * (typeof x === 'string' ? (x as string).localeCompare(y as string) : (x as number) - (y as number)); });
  const per = 50, pages = Math.max(1, Math.ceil(list.length / per));
  allPage = Math.max(0, Math.min(allPage, pages - 1));
  const page = list.slice(allPage * per, allPage * per + per);
  const th = (k: keyof OvStock, l: string, c = '') => `<th class="${c}"><button data-sort="${String(k)}">${l}${allSort === k ? (allDir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
  app.innerHTML = `
  <section class="hero slim"><div class="wrap"><h1>Alle ${o.stocks.length} Werte</h1>${searchHtml()}</div></section>
  <section class="sec"><div class="wrap">
    <div class="chips">${groups.map(g => `<button data-g="${esc(g)}" class="${g === allGroup ? 'on' : ''}">${esc(g)}</button>`).join('')}</div>
    <div class="scroll"><table class="tbl">
      <thead><tr>${th('n', 'Name')}<th class="hide-s">Verlauf</th>${th('last', 'Kurs', 'r')}${th('d1', 'Heute', 'r')}${th('m1', '1 Monat', 'r hide-s')}${th('y1', '1 Jahr', 'r hide-s')}${th('sig', 'Signal')}</tr></thead>
      <tbody>${page.map(s => `<tr data-sym="${esc(s.s)}"><td><a href="#${key(s.s)}"><b>${esc(s.n)}</b></a><br><small class="mute">${esc(s.s)}</small></td>
        <td class="hide-s">${spark(s.id?.length ? s.id : s.sp, 90, 26, s.id?.length ? s.prev : undefined)}</td>
        <td class="r"><span data-lp="${esc(s.s)}">${px(s.last)}</span> <small class="mute">${esc(s.cur)}</small></td><td class="r"><span class="${cls(s.d1)}" data-lc="${esc(s.s)}">${fmtPct(s.d1)}</span></td>
        <td class="r hide-s ${cls(s.m1)}">${fmtPct(s.m1)}</td><td class="r hide-s ${cls(s.y1)}">${fmtPct(s.y1)}</td><td>${pill(s.sl)}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="pager"><button id="prev" ${allPage === 0 ? 'disabled' : ''}>← Zurück</button><span>Seite ${allPage + 1} von ${pages} · ${list.length} Werte</span><button id="next" ${allPage >= pages - 1 ? 'disabled' : ''}>Weiter →</button></div>
  </div></section>`;
  bindSearch();
  app.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach(b => b.onclick = () => { const k = b.dataset.sort as keyof OvStock; allDir = allSort === k ? -allDir : (k === 'n' ? 1 : -1); allSort = k; allStocks(); });
  app.querySelectorAll<HTMLButtonElement>('[data-g]').forEach(b => b.onclick = () => { allGroup = b.dataset.g!; allPage = 0; allStocks(); });
  document.getElementById('prev')!.onclick = () => { allPage--; allStocks(); scrollTo(0, 0); };
  document.getElementById('next')!.onclick = () => { allPage++; allStocks(); scrollTo(0, 0); };
}

// ---------- Mouse-Over ----------
let tipTimer = 0, tipFor = '';
function showTip(el: HTMLElement) {
  const s = bySym.get(el.dataset.sym!);
  if (!s || !el.isConnected) return;
  tipFor = s.s;
  const intraday = s.id && s.id.length > 3;
  tip.innerHTML = `<div class="tt"><span><b>${esc(s.n)}</b><small>${esc(s.s)} · ${esc(s.g.join(', '))}</small></span>${pill(s.sl)}</div>
    <div class="scm"><span class="px">${px(s.last)} <small>${esc(s.cur)}</small></span><span class="${cls(s.d1)}"><b>${fmtPct(s.d1)}</b> heute</span></div>
    <div class="tch">${spark(intraday ? s.id! : s.sp, 300, 70, intraday ? s.prev : undefined)}<small>${intraday ? `Tagesverlauf, Stand ${timeStr(ov?.liveAt)} Uhr` : 'Letzte 30 Handelstage'}</small></div>
    <div class="tk"><span>1 Woche <b class="${cls(s.w1)}">${fmtPct(s.w1)}</b></span><span>1 Monat <b class="${cls(s.m1)}">${fmtPct(s.m1)}</b></span><span>${esc(s.tr)}</span></div>
    ${s.news.length ? `<ul class="tnews">${s.news.map(n => `<li><i class="dot ${n.tone}"></i><span>${esc(n.t)}<small>${esc(n.src)} · ${esc(n.d)}</small></span></li>`).join('')}</ul>` : '<p class="mute">Keine aktuellen Schlagzeilen.</p>'}`;
  tip.hidden = false;
  const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2, y = r.bottom + 8;
  x = Math.max(8, Math.min(innerWidth - tw - 8, x));
  if (y + th > innerHeight - 8) y = Math.max(8, r.top - th - 8);
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
function hideTip() { clearTimeout(tipTimer); tip.hidden = true; tipFor = ''; }
if (matchMedia('(hover: hover)').matches) {
  document.addEventListener('mouseover', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-sym]');
    if (!el) return;
    if (el.dataset.sym === tipFor && !tip.hidden) return;
    clearTimeout(tipTimer);
    tipTimer = window.setTimeout(() => showTip(el), 180);
  });
  document.addEventListener('mouseout', e => {
    const el = (e.target as HTMLElement).closest('[data-sym]');
    if (el && !el.contains(e.relatedTarget as Node)) hideTip();
  });
  addEventListener('scroll', hideTip, { passive: true });
}

// ---------- Watchlist bearbeiten ----------
function openAdd() {
  const render = (q = '') => {
    const items = q.trim() ? find(q, 30) : watch.map(s => bySym.get(s)).filter((x): x is OvStock => !!x);
    dlg.querySelector('.pick')!.innerHTML = items.map(i => {
      const on = watch.includes(i.s);
      return `<button data-s="${esc(i.s)}" aria-pressed="${on}"><span><b>${esc(i.n)}</b> <span class="mute">${esc(i.s)}</span></span><span>${on ? '✓ Entfernen' : '+ Hinzufügen'}</span></button>`;
    }).join('') || '<p class="mute">Kein Treffer.</p>';
  };
  dlg.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="dt">
    <div class="head"><h2 id="dt">Watchlist bearbeiten</h2><button id="close">Fertig</button></div>
    <input id="wq" type="search" placeholder="Aktie suchen und hinzufügen" autocomplete="off">
    <p class="mute" style="margin:8px 0 0">Ohne Suche siehst du deine aktuelle Watchlist.</p>
    <div class="pick"></div></div>`;
  dlg.hidden = false;
  render();
  const q = dlg.querySelector<HTMLInputElement>('#wq')!;
  q.oninput = () => render(q.value);
  q.focus();
  dlg.querySelector('.pick')!.addEventListener('click', ev => {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b) return;
    const sym = b.dataset.s!;
    watch = watch.includes(sym) ? watch.filter(x => x !== sym) : [...watch, sym];
    store.set('watchlist', watch);
    render(q.value);
  });
  const close = () => { dlg.hidden = true; route(); };
  dlg.querySelector<HTMLButtonElement>('#close')!.onclick = close;
  dlg.onclick = ev => { if (ev.target === dlg) close(); };
  dlg.onkeydown = ev => { if (ev.key === 'Escape') close(); };
}

// ---------- Detailseite ----------
function gauge(score: number, label: string) {
  const segs = [['Verkaufen', -100, -40], ['Eher verkaufen', -40, -15], ['Halten', -15, 15], ['Eher kaufen', 15, 40], ['Kaufen', 40, 100]] as const;
  const P = (v: number, r: number) => { const a = Math.PI * (1 - (v + 100) / 200); return [100 + r * Math.cos(a), 100 - r * Math.sin(a)]; };
  const arc = (a: number, b: number) => { const [x1, y1] = P(a, 80), [x2, y2] = P(b, 80); return `M${x1.toFixed(1)},${y1.toFixed(1)} A80,80 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)}`; };
  const [nx, ny] = P(score, 66);
  return `<svg viewBox="0 0 200 118" class="gauge" role="img" aria-label="Signal ${esc(label)}, ${score} Punkte">
    ${segs.map(([l, a, b]) => `<path d="${arc(a + 1, b - 1)}" stroke="${SIG_COL[l]}" stroke-width="18" fill="none" opacity="${l === label ? 1 : .35}"/>`).join('')}
    <line x1="100" y1="100" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    <circle cx="100" cy="100" r="7" fill="currentColor"/>
    <text x="14" y="116" font-size="10" fill="currentColor" opacity=".8">Verkaufen</text><text x="186" y="116" font-size="10" fill="currentColor" opacity=".8" text-anchor="end">Kaufen</text>
  </svg>`;
}

async function detail(sym: string) {
  const o = bySym.get(sym)!;
  app.innerHTML = `<section class="hero"><div class="wrap"><a class="back" href="#markt">← Zurück</a><h1>${esc(o.n)}</h1><p>Lade Kursdaten …</p></div></section>`;
  let data: StockData;
  try { data = await getStock(sym); } catch (e) { app.querySelector('.hero p')!.textContent = 'Kursdaten konnten nicht geladen werden: ' + (e as Error).message; return; }
  if (location.hash.slice(1) !== key(sym)) return;
  const a: Analysis = analyze(data);
  const i = data.instrument, m = a.metrics;
  const ctx: StockContext = { instrument: i, analysis: a };
  let r: Report;
  try { r = await engine.report(ctx); } catch { r = await engines[0].report(ctx); }
  const inWatch = watch.includes(i.symbol);
  const intraday = !!(o.id && o.id.length > 3);
  const ranges: [number, string][] = [...(intraday ? [[0, 'Heute'] as [number, string]] : []), [21, '1 M'], [63, '3 M'], [126, '6 M'], [252, '1 J']];
  if (!ranges.some(([d]) => d === range)) range = 126;

  app.innerHTML = `
  <section class="hero"><div class="wrap">
    <a class="back" href="#markt">← Zurück zum Markt</a>
    <div class="date">${esc(i.symbol)}${i.sector ? ' · ' + esc(i.sector) : ''} · ${esc(o.g.join(', '))} · ${esc(i.currency)}</div>
    <div class="split">
    <div><h1>${esc(i.name)}</h1>
    <p>${esc(r.headline)}</p>
    <div class="figs">
      <div class="fig"><b data-lp="${esc(o.s)}">${px(o.last)}</b><span>Kurs (${esc(i.currency)}) · ${usSymbol(o.s) && fh ? 'live' : `<span data-time>${timeStr(ov?.liveAt)}</span>`}</span></div>
      <div class="fig"><b data-lc="${esc(o.s)}">${fmtPct(o.d1)}</b><span>Heute</span></div>
      <div class="fig"><b>${fmtPct(m.change1y)}</b><span>1 Jahr</span></div>
      <div class="fig"><b>${a.risk.level} / 5</b><span>Risiko: ${esc(a.risk.label)}</span></div>
    </div></div>
    <div class="panel center"><div class="date">Regel-Signal</div>${gauge(a.signal.score, a.signal.label)}
      <div class="sig" style="color:${SIG_COL[a.signal.label]}">${esc(a.signal.label)}</div><div>${a.signal.score > 0 ? '+' : ''}${a.signal.score} von ±100 Punkten</div></div>
    </div>
  </div></section>
  <section class="sec"><div class="wrap grid2">
    <div>
      <div class="card">
        <div class="head"><h2>Kursverlauf</h2>
          <div class="ranges" role="group" aria-label="Zeitraum">${ranges.map(([d, l]) => `<button data-d="${d}" class="${d === range ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        <svg class="chart" id="chart" role="img" aria-label="Kursverlauf ${esc(i.name)}"></svg>
        <p class="mute" id="leg"></p>
      </div>
      <div class="card"><h2>Warum dieses Signal?</h2>
        <div class="fac">${a.signal.factors.map(f => `<div class="fr"><span class="fn">${esc(f.name)}<small>${esc(f.text)}</small></span>
          <span class="ft"><i style="${f.points >= 0 ? 'left:50%' : `left:${50 - Math.abs(f.points) / 30 * 50}%`};width:${Math.max(Math.abs(f.points) / 30 * 50, .8)}%;background:${f.points >= 0 ? 'var(--buy)' : 'var(--sell)'}"></i></span>
          <span class="fp">${f.points > 0 ? '+' : ''}${f.points}</span></div>`).join('')}</div>
        <p class="mute" style="margin-top:10px">Das Signal entsteht nach festen Regeln aus Kursverlauf, Schlagzeilen und Schwankung. Bilanzen, Bewertung und deine persönliche Lage fließen nicht ein. Es ist keine persönliche Anlageberatung.</p>
      </div>
      <div class="card"><h2>Einschätzung</h2><p>${esc(r.summary)}</p>
        ${a.signals.length ? `<h3>Auffällig</h3><ul class="signals">${a.signals.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      </div>
      <div class="card"><h2>Risiko ${riskBar(a.risk.level)}</h2><p>${esc(r.riskText)}</p></div>
      <div class="card"><h2>Ausblick in Szenarien</h2>
        <div class="scen">${r.outlook.map(x => `<div><b>${esc(x.title)}</b><br>${esc(x.text)}</div>`).join('')}</div>
        <p class="mute" style="margin-top:10px">Keine Prognose: Die Spannen beruhen auf der bisherigen Schwankung der Aktie.</p>
      </div>
      <div class="card"><h2>Nachrichten</h2>
        ${a.news.length ? `<ul class="news">${a.news.map(n => `<li><span class="tag ${n.tone === 'positiv' ? 'up' : n.tone === 'negativ' ? 'down' : 'mute'}">${n.tone}</span>${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a>` : esc(n.title)}<br><small class="mute">${esc(n.source)} · ${esc(n.date)}</small></li>`).join('')}</ul>` : '<p class="mute">Keine aktuellen Schlagzeilen.</p>'}
      </div>
    </div>
    <div>
      <div class="card tip"><h3>Tipp für Einsteiger</h3><p>${esc(r.beginnerTip)}</p></div>
      <div class="card"><h2>Kennzahlen</h2><div class="kv">
        ${kv('1 Woche', fmtPct(m.change1w))}${kv('1 Monat', fmtPct(m.change1m))}
        ${kv('52-W-Hoch', px(m.high52))}${kv('52-W-Tief', px(m.low52))}
        ${kv('50-Tage-Schnitt', m.sma50 ? px(m.sma50) : 'n. v.')}${kv('200-Tage-Schnitt', m.sma200 ? px(m.sma200) : 'n. v.')}
        ${kv('RSI (14)', m.rsi14 !== null ? num(m.rsi14, 0) : 'n. v.')}${kv('Volatilität', num(m.volatility, 0) + ' %')}
        ${kv('Max. Rückschlag 1 J', fmtPct(m.maxDrawdown))}${kv('Dividende', i.dividendYield ? '≈ ' + num(i.dividendYield, 1) + ' %' : 'n. v.')}
      </div></div>
      <div class="card"><h2>Frag nach</h2>
        <div class="chat" id="chat" aria-live="polite"></div>
        <div class="chips">${['Kaufen oder verkaufen?', 'Wie riskant ist die Aktie?', 'Warum hat sie sich bewegt?', 'Wie ist der Ausblick?', 'Was ist der RSI?'].map(q => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <form class="ask" id="ask"><input id="qq" placeholder="Deine Frage …" autocomplete="off" aria-label="Deine Frage"><button class="pri">Senden</button></form>
        <p class="mute" style="margin-top:8px">Antwortet heute regelbasiert. Freie Fragen folgen mit der KI-Anbindung.</p>
      </div>
      <div class="card"><button id="tw" style="width:100%">${inWatch ? 'Aus Watchlist entfernen' : 'Zur Watchlist hinzufügen'}</button></div>
    </div>
  </div></section>`;

  const svg = document.getElementById('chart') as unknown as SVGSVGElement;
  const leg = document.getElementById('leg')!;
  const draw = () => {
    if (range === 0 && intraday) { drawLine(svg, o.id!, o.prev, ['Börsenstart', `${timeStr(ov?.liveAt)} Uhr`]); leg.innerHTML = `<span style="color:var(--line2)">━</span> Kurs heute &nbsp; <span style="color:var(--acc)">┅</span> Schlusskurs gestern`; }
    else { drawChart(svg, data, range); leg.innerHTML = `<span style="color:var(--line2)">━</span> Kurs &nbsp; <span style="color:var(--acc)">┅</span> 200-Tage-Durchschnitt`; }
  };
  const ro = new ResizeObserver(draw); ro.observe(svg);
  app.querySelectorAll<HTMLButtonElement>('.ranges button').forEach(b => b.onclick = () => {
    range = +b.dataset.d!; store.set('range', range);
    app.querySelectorAll('.ranges button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });

  const log = chats.get(sym) ?? [{ me: false, text: `Hallo! Frag mich etwas zu ${i.name} – z. B. zum Signal, zum Risiko oder zu Fachbegriffen.` }];
  chats.set(sym, log);
  const chatEl = document.getElementById('chat')!;
  const paint = () => { chatEl.innerHTML = log.map(x => `<div class="msg ${x.me ? 'me' : 'bot'}">${esc(x.text)}</div>`).join(''); chatEl.scrollTop = chatEl.scrollHeight; };
  const ask = async (q: string) => {
    if (!q.trim()) return;
    log.push({ me: true, text: q });
    let ans: string;
    try { ans = await engine.answer(q, ctx); } catch (e) { ans = (e as Error).message; }
    log.push({ me: false, text: ans });
    paint();
  };
  paint();
  app.querySelectorAll<HTMLButtonElement>('.chips button').forEach(b => b.onclick = () => ask(b.dataset.q!));
  const form = document.getElementById('ask') as HTMLFormElement, qq = document.getElementById('qq') as HTMLInputElement;
  form.onsubmit = ev => { ev.preventDefault(); ask(qq.value); qq.value = ''; };
  document.getElementById('tw')!.onclick = () => {
    watch = watch.includes(i.symbol) ? watch.filter(x => x !== i.symbol) : [...watch, i.symbol];
    store.set('watchlist', watch); detail(sym);
  };
}

const kv = (l: string, v: string) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`;

function drawLine(svg: SVGSVGElement, v: number[], ref: number | null, labels: [string, string], extra?: number[]) {
  const w = svg.clientWidth || 600, h = svg.clientHeight || 260, padL = 8, padR = 60, pad = 14;
  const n = v.length;
  const vals = [...v, ...(ref ? [ref] : []), ...(extra ?? []).filter(x => !isNaN(x))];
  const min = Math.min(...vals), max = Math.max(...vals);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const sx = (w - padL - padR) / Math.max(1, n - 1), sy = (h - pad * 2) / (max - min || 1);
  const X = (i: number) => padL + i * sx, Y = (y: number) => h - pad - (y - min) * sy;
  const line = v.map((y, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join('');
  let ex = '', st = false;
  (extra ?? []).forEach((y, i) => { if (isNaN(y)) return; ex += `${st ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`; st = true; });
  const up = v[n - 1] >= (ref ?? v[0]);
  const ticks = [min, (min + max) / 2, max];
  svg.innerHTML = `
    ${ticks.map(t => `<line x1="${padL}" x2="${w - padR}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${w - padR + 6}" y="${Y(t) + 4}" font-size="12" fill="var(--mute)">${px(t)}</text>`).join('')}
    <path d="${line} L${X(n - 1)},${h - pad} L${padL},${h - pad} Z" fill="${up ? 'var(--up)' : 'var(--down)'}" opacity=".1"/>
    <path d="${line}" fill="none" stroke="var(--line2)" stroke-width="2.2" stroke-linejoin="round"/>
    ${ref ? `<line x1="${padL}" x2="${w - padR}" y1="${Y(ref)}" y2="${Y(ref)}" stroke="var(--acc)" stroke-width="1.6" stroke-dasharray="5 4"/>` : ''}
    ${ex ? `<path d="${ex}" fill="none" stroke="var(--acc)" stroke-width="1.6" stroke-dasharray="5 4"/>` : ''}
    <circle cx="${X(n - 1)}" cy="${Y(v[n - 1])}" r="4" fill="${up ? 'var(--up)' : 'var(--down)'}"/>
    <text x="${padL}" y="${h - 1}" font-size="12" fill="var(--mute)">${esc(labels[0])}</text>
    <text x="${w - padR}" y="${h - 1}" font-size="12" fill="var(--mute)" text-anchor="end">${esc(labels[1])}</text>`;
}

function drawChart(svg: SVGSVGElement, data: StockData, days: number) {
  const all = data.candles.map(c => c.close);
  const n = Math.min(days, all.length);
  const sma200 = all.map((_, idx) => idx >= 199 ? all.slice(idx - 199, idx + 1).reduce((a, b) => a + b, 0) / 200 : NaN).slice(-n);
  const dates = data.candles.slice(-n);
  const d = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: '2-digit' });
  drawLine(svg, all.slice(-n), null, [d(dates[0].date), d(dates[n - 1].date)], sma200);
}

// ---------- Einstellungen ----------
function settings() {
  const o = ov!;
  app.innerHTML = `
  <section class="hero slim"><div class="wrap"><h1>Einstellungen</h1><p>Datenquelle und Analyse-Engine sind austauschbar. Alles läuft kostenlos.</p></div></section>
  <section class="sec"><div class="wrap grid2">
    <div>
      <div class="card"><h2>Analyse-Engine</h2>
        ${engines.map(e => `<label class="opt"><input type="radio" name="eng" value="${e.id}" ${e === engine ? 'checked' : ''} ${e.available ? '' : 'disabled'}><span><b>${esc(e.name)}</b><br><span class="mute">${e.available ? 'Erzeugt Briefing, Signal, Einschätzung und Antworten aus festen Regeln.' : 'Vorbereitet, aber noch nicht aktiv.'}</span></span></label>`).join('')}
      </div>
      <div class="card"><h2>Daten</h2>
        <p>Quelle: <b>${preview ? 'Beispieldaten (erfunden, nur Vorschau)' : esc(o.source)}</b>, ${o.stocks.length} Werte, ${o.indices.length} Indizes.</p>
        <p class="mute">Kurse werden werktags alle 15 Minuten aktualisiert, Historie, Nachrichten und Signale zweimal täglich. Die Seite lädt neue Kurse jede Minute nach.</p>
        <label class="mute" for="file">Eigene Datendatei (JSON) laden:</label>
        <input type="file" id="file" accept=".json,application/json"><p id="ferr" class="err"></p>
      </div>
    </div>
    <div>
      <div class="card"><h2>Sekunden-Live für US-Aktien</h2>
        <p class="mute">Mit einem kostenlosen Schlüssel von Finnhub laufen die Kurse von US-Aktien sekündlich mit (bis zu 50 gleichzeitig: deine Watchlist und was gerade angezeigt wird). Der Schlüssel bleibt nur in diesem Browser gespeichert.</p>
        <ol class="mute steps"><li>Auf <a href="https://finnhub.io/register" target="_blank" rel="noopener">finnhub.io/register</a> kostenlos anmelden.</li><li>Im Dashboard den „API Key“ kopieren.</li><li>Hier einfügen und speichern.</li></ol>
        <form id="fhf" class="ask"><input id="fhk" type="password" autocomplete="off" placeholder="Finnhub-Schlüssel" value="${esc(fhKey)}" aria-label="Finnhub-Schlüssel"><button class="pri">Speichern</button></form>
        <p>Status: <b id="fhst">${fh ? esc(document.getElementById('livedot')!.textContent ?? '') : 'aus'}</b></p>
      </div>
      <div class="card"><h2>Watchlist</h2><p>${watch.length} Werte beobachtet.</p><button id="edit" class="pri">Watchlist bearbeiten</button></div>
      <div class="card"><h2>Hinweis</h2><p class="mute">Diese App gibt keine Anlageberatung. Sie hilft dir, Kursbewegungen, Risiken und Nachrichten einzuordnen.</p></div>
    </div>
  </div></section>`;
  app.querySelectorAll<HTMLInputElement>('input[name=eng]').forEach(r => r.onchange = () => { engine = engines.find(e => e.id === r.value) ?? engines[0]; });
  document.getElementById('edit')!.onclick = openAdd;
  (document.getElementById('fhf') as HTMLFormElement).onsubmit = ev => {
    ev.preventDefault();
    fhKey = (document.getElementById('fhk') as HTMLInputElement).value.trim();
    store.set('finnhub', fhKey);
    startLive();
    document.getElementById('fhst')!.textContent = fhKey ? 'Live verbindet …' : 'aus';
  };
  document.getElementById('file')!.onchange = async ev => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const snap = validate(JSON.parse(await f.text()));
      for (const s of snap.stocks) demoDetails.set(s.instrument.symbol, s);
      const extra = snap.stocks.map(s => toOv(s, 'Eigene Datei'));
      const b = base ?? o;
      setOverview({ ...b, stocks: [...b.stocks.filter(x => !extra.some(e => e.s === x.s)), ...extra] }, live);
      settings();
    } catch (e) { document.getElementById('ferr')!.textContent = (e as Error).message; }
  };
}

start();

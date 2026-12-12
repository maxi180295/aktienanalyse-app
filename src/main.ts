import './ui/style.css';
import type { Analysis, Report, Snapshot, StockData } from './core/types';
import { analyze, fmtPct } from './core/analysis';
import type { StockContext, TextEngine } from './core/engine';
import { ClaudeEngine } from './core/engine';
import { RuleEngine } from './core/rule-engine';
import { DemoProvider, SnapshotProvider, validate } from './data/provider';
import type { DataProvider } from './data/provider';
import { DEFAULT_WATCHLIST } from './data/universe';
import { store } from './ui/store';

// ---------- Zustand ----------
const engines: TextEngine[] = [new RuleEngine(), new ClaudeEngine()];
let engine: TextEngine = engines[0];
let snapshot: Snapshot;
let byKey = new Map<string, { data: StockData; analysis: Analysis }>();
let watch: string[] = store.get('watchlist', DEFAULT_WATCHLIST);
let range = store.get('range', 126);
const chats = new Map<string, { me: boolean; text: string }[]>();

const app = document.getElementById('app')!;
const dlg = document.getElementById('dlg')!;

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const key = (sym: string) => 'a-' + sym.replace(/[^A-Za-z0-9]+/g, '-');
const num = (x: number, d = 2) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const cls = (x: number) => (x > 0.05 ? 'up' : x < -0.05 ? 'down' : '');
const riskBar = (l: number) => `<span class="risk" title="Risiko ${l} von 5" aria-label="Risiko ${l} von 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= l ? 'f' : ''}"></i>`).join('')}</span>`;
const ctxOf = (sym: string): StockContext | null => {
  const e = byKey.get(key(sym));
  return e ? { instrument: e.data.instrument, analysis: e.analysis } : null;
};

// ---------- Daten laden ----------
async function realProvider(): Promise<DataProvider | null> {
  // Echte Tagesdaten: data.json neben der App (täglich per GitHub Action aus Yahoo Finance erzeugt).
  try {
    const r = await fetch('./data.json', { method: 'HEAD', cache: 'no-cache' });
    if (r.ok) return new SnapshotProvider('./data.json');
  } catch { /* keine Datei */ }
  return null;
}

let preview = false;
function use(s: Snapshot) {
  snapshot = s;
  preview = s.source === 'demo';
  byKey = new Map(s.stocks.map(d => [key(d.instrument.symbol), { data: d, analysis: analyze(d) }]));
  const last = s.stocks.map(d => d.candles[d.candles.length - 1]?.date).sort().pop();
  document.getElementById('src')!.textContent = preview
    ? 'Datenquelle: erfundene Beispieldaten (Vorschau).'
    : `Datenquelle: ${s.source}, letzter Handelstag ${last ?? '–'}, abgerufen ${new Date(s.generatedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}.`;
  document.getElementById('banner')!.hidden = !preview;
}

async function start() {
  const p = await realProvider();
  if (p) {
    try { use(await p.load()); return route(); } catch (e) { console.warn(e); }
  }
  noData();
}

function noData() {
  app.innerHTML = `<section class="hero"><div class="wrap narrow">
    <h1>Noch keine echten Kursdaten geladen</h1>
    <p>Die App arbeitet mit echten Tageskursen und Schlagzeilen aus Yahoo Finance. Diese kommen als Datei <code>data.json</code>, die jeden Werktag automatisch erzeugt wird, sobald die App auf GitHub läuft.</p>
    <p>Hier in der Vorschau fehlt diese Datei noch. Du kannst eine <code>data.json</code> laden oder dir die Oberfläche mit Beispieldaten ansehen.</p>
    <div class="acts"><label class="btn pri" for="nf">data.json laden</label><input type="file" id="nf" accept=".json,application/json" hidden>
    <button id="pv">Oberfläche mit Beispieldaten ansehen</button></div><p id="nerr" class="err"></p>
  </div></section>`;
  document.getElementById('pv')!.onclick = async () => { use(await new DemoProvider().load()); route(); };
  document.getElementById('nf')!.onchange = async ev => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try { use(validate(JSON.parse(await f.text()))); route(); } catch (e) { document.getElementById('nerr')!.textContent = (e as Error).message; }
  };
}

// ---------- Routing ----------
function route() {
  if (!snapshot) return noData();
  const h = location.hash.slice(1) || 'briefing';
  document.querySelectorAll<HTMLAnchorElement>('nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === h));
  if (h.startsWith('a-') && byKey.has(h)) return detail(h);
  if (h === 'einstellungen') return settings();
  return briefing();
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

// ---------- Signale (Grafik) ----------
const SIG_COL: Record<string, string> = { 'Kaufen': 'var(--buy)', 'Eher kaufen': 'var(--buy2)', 'Halten': 'var(--hold)', 'Eher verkaufen': 'var(--sell2)', 'Verkaufen': 'var(--sell)' };
const pill = (l: string) => `<span class="pill" style="--c:${SIG_COL[l]}">${esc(l)}</span>`;

function gauge(score: number, label: string) {
  // Halbkreis-Tacho: links Verkaufen, rechts Kaufen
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

function signalBars(ctxs: StockContext[]) {
  const rows = [...ctxs].sort((x, y) => y.analysis.signal.score - x.analysis.signal.score);
  return `<div class="sbars">${rows.map(c => {
    const g = c.analysis.signal, w = Math.abs(g.score) / 2;
    return `<a class="sb" href="#${key(c.instrument.symbol)}"><span class="sbn">${esc(c.instrument.name)}</span>
      <span class="sbt"><i style="${g.score >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${Math.max(w, 1)}%;background:${SIG_COL[g.label]}"></i></span>
      <span class="sbl">${esc(g.label)}</span></a>`;
  }).join('')}<div class="sbx"><span></span><span>← Verkaufen</span><span>Kaufen →</span><span></span></div></div>`;
}

// ---------- Briefing ----------
async function briefing() {
  const ctxs = watch.map(ctxOf).filter((c): c is StockContext => !!c);
  const b = await engine.briefing(ctxs);
  const avg = ctxs.length ? ctxs.reduce((s, c) => s + c.analysis.metrics.change1d, 0) / ctxs.length : 0;
  const up = ctxs.filter(c => c.analysis.metrics.change1d > 0).length;
  const buys = ctxs.filter(c => c.analysis.signal.score >= 15).length;
  const sells = ctxs.filter(c => c.analysis.signal.score <= -15).length;
  const today = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  app.innerHTML = `
  <section class="hero"><div class="wrap split">
    <div>
      <div class="date">Tagesbriefing · ${esc(today)}</div>
      <h1>${esc(b.headline)}</h1>
      ${b.paragraphs.slice(0, 3).map(p => `<p>${esc(p)}</p>`).join('')}
      <div class="figs">
        <div class="fig"><b>${fmtPct(avg)}</b><span>Ø heute</span></div>
        <div class="fig"><b>${up}/${ctxs.length}</b><span>im Plus</span></div>
        <div class="fig"><b style="color:var(--buy)">${buys}</b><span>Kaufsignale</span></div>
        <div class="fig"><b style="color:var(--sell)">${sells}</b><span>Verkaufssignale</span></div>
      </div>
    </div>
    <div class="panel"><h2>Signale deiner Watchlist</h2>${ctxs.length ? signalBars(ctxs) : '<p>Noch keine Werte.</p>'}</div>
  </div></section>
  <section class="sec"><div class="wrap">
    <div class="head"><h2>Deine Watchlist</h2><button id="add" class="pri">Werte bearbeiten</button></div>
    <div class="cards">${ctxs.map(cardHtml).join('') || '<p class="mute">Noch keine Werte. Füge welche hinzu.</p>'}</div>
    ${b.paragraphs.length > 3 ? `<div class="note">${b.paragraphs.slice(3).map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
  </div></section>`;
  document.getElementById('add')!.onclick = openAdd;
  drawSparks();
}

function cardHtml(c: StockContext) {
  const m = c.analysis.metrics, i = c.instrument, g = c.analysis.signal;
  return `<a class="sc" href="#${key(i.symbol)}" style="--c:${SIG_COL[g.label]}">
    <div class="sct"><span><b>${esc(i.name)}</b><small>${esc(i.symbol)} · ${esc(i.sector)}</small></span>${pill(g.label)}</div>
    <div class="scm"><span class="px">${num(m.last)} <small>${esc(i.currency)}</small></span><span class="${cls(m.change1d)}">${fmtPct(m.change1d)}</span></div>
    <svg class="spark" data-sym="${esc(i.symbol)}" aria-hidden="true"></svg>
    <div class="scf"><span>3 Monate ${fmtPct(pctOf(c, 63))}</span><span>Risiko ${riskBar(c.analysis.risk.level)}</span></div>
  </a>`;
}
const pctOf = (c: StockContext, n: number) => { const v = byKey.get(key(c.instrument.symbol))!.data.candles; const a = v[Math.max(0, v.length - 1 - n)].close; return (v[v.length - 1].close - a) / a * 100; };

function drawSparks() {
  document.querySelectorAll<SVGSVGElement>('svg.spark').forEach(svg => {
    const e = byKey.get(key(svg.dataset.sym!));
    if (!e) return;
    const v = e.data.candles.slice(-63).map(c => c.close);
    const w = svg.clientWidth || 260, h = 44;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const col = v[v.length - 1] >= v[0] ? 'var(--up)' : 'var(--down)';
    svg.innerHTML = `<path d="${path(v, w, h, 3)}" fill="none" stroke="${col}" stroke-width="2"/>`;
  });
}

function path(v: number[], w: number, h: number, pad: number, min = Math.min(...v), max = Math.max(...v)) {
  const sx = (w - pad * 2) / Math.max(1, v.length - 1), sy = (h - pad * 2) / (max - min || 1);
  return v.map((y, i) => `${i ? 'L' : 'M'}${(pad + i * sx).toFixed(1)},${(h - pad - (y - min) * sy).toFixed(1)}`).join('');
}

// ---------- Watchlist bearbeiten ----------
function openAdd() {
  const render = (q = '') => {
    const s = q.toLowerCase();
    const items = snapshot.stocks.map(d => d.instrument)
      .filter(i => !s || i.name.toLowerCase().includes(s) || i.symbol.toLowerCase().includes(s) || i.sector.toLowerCase().includes(s));
    dlg.querySelector('.pick')!.innerHTML = items.map(i => {
      const on = watch.includes(i.symbol);
      return `<button data-sym="${esc(i.symbol)}" aria-pressed="${on}"><span><b>${esc(i.name)}</b> <span class="mute">${esc(i.symbol)} · ${esc(i.market)}</span></span><span>${on ? 'Entfernen' : 'Hinzufügen'}</span></button>`;
    }).join('') || '<p class="mute">Kein Treffer in den verfügbaren Daten.</p>';
  };
  dlg.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="dt">
    <div class="head"><h2 id="dt">Watchlist bearbeiten</h2><button id="close">Fertig</button></div>
    <input id="q" placeholder="Name, Kürzel oder Branche suchen" autocomplete="off">
    <div class="pick"></div></div>`;
  dlg.hidden = false;
  render();
  const q = dlg.querySelector<HTMLInputElement>('#q')!;
  q.oninput = () => render(q.value);
  q.focus();
  dlg.querySelector('.pick')!.addEventListener('click', ev => {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b) return;
    const sym = b.dataset.sym!;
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
async function detail(k: string) {
  const { data, analysis: a } = byKey.get(k)!;
  const i = data.instrument, m = a.metrics;
  const ctx = { instrument: i, analysis: a };
  let r: Report;
  try { r = await engine.report(ctx); } catch { r = await engines[0].report(ctx); }
  const inWatch = watch.includes(i.symbol);

  app.innerHTML = `
  <section class="hero"><div class="wrap">
    <a class="back" href="#briefing">← Zurück zum Briefing</a>
    <div class="date">${esc(i.symbol)} · ${esc(i.sector)} · ${esc(i.kind)} · ${esc(i.currency)}</div>
    <div class="split">
    <div><h1>${esc(i.name)}</h1>
    <p>${esc(r.headline)}</p>
    <div class="figs">
      <div class="fig"><b>${num(m.last)}</b><span>Letzter Kurs (${esc(i.currency)})</span></div>
      <div class="fig"><b>${fmtPct(m.change1d)}</b><span>Heute</span></div>
      <div class="fig"><b>${fmtPct(m.change1y)}</b><span>1 Jahr</span></div>
      <div class="fig"><b>${a.risk.level} / 5</b><span>Risiko: ${esc(a.risk.label)}</span></div>
    </div></div>
    <div class="panel center"><div class="date">Regel-Signal</div>${gauge(a.signal.score, a.signal.label)}
      <div class="sig" style="color:${SIG_COL[a.signal.label]}">${esc(a.signal.label)}</div><div>${a.signal.score > 0 ? '+' : ''}${a.signal.score} von ±100 Punkten</div></div>
    </div>
  </div></section>
  <section class="sec"><div class="wrap grid2">
    <div>
      <div class="card"><h2>Warum dieses Signal?</h2>
        <div class="fac">${a.signal.factors.map(f => `<div class="fr"><span class="fn">${esc(f.name)}<small>${esc(f.text)}</small></span>
          <span class="ft"><i style="${f.points >= 0 ? 'left:50%' : `left:${50 - Math.abs(f.points) / 30 * 50}%`};width:${Math.max(Math.abs(f.points) / 30 * 50, .8)}%;background:${f.points >= 0 ? 'var(--buy)' : 'var(--sell)'}"></i></span>
          <span class="fp">${f.points > 0 ? '+' : ''}${f.points}</span></div>`).join('')}</div>
        <p class="mute" style="margin-top:10px">Das Signal entsteht nach festen Regeln aus Kursverlauf, Schlagzeilen und Schwankung. Bilanzen, Bewertung und deine persönliche Lage fließen nicht ein. Es ist keine persönliche Anlageberatung.</p>
      </div>
      <div class="card">
        <div class="head"><h2>Kursverlauf</h2>
          <div class="ranges" role="group" aria-label="Zeitraum">${[[21, '1 M'], [63, '3 M'], [126, '6 M'], [252, '1 J']].map(([d, l]) => `<button data-d="${d}" class="${d === range ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        <svg class="chart" id="chart" role="img" aria-label="Kursverlauf ${esc(i.name)}"></svg>
        <p class="mute"><span style="color:var(--line2)">━</span> Kurs &nbsp; <span style="color:var(--acc)">┅</span> 200-Tage-Durchschnitt</p>
      </div>
      <div class="card"><h2>Einschätzung</h2><p>${esc(r.summary)}</p>
        ${a.signals.length ? `<h3>Auffällig</h3><ul class="signals">${a.signals.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      </div>
      <div class="card"><h2>Risiko ${riskBar(a.risk.level)}</h2><p>${esc(r.riskText)}</p></div>
      <div class="card"><h2>Ausblick in Szenarien</h2>
        <div class="scen">${r.outlook.map(o => `<div><b>${esc(o.title)}</b><br>${esc(o.text)}</div>`).join('')}</div>
        <p class="mute" style="margin-top:10px">Keine Prognose: Die Spannen beruhen auf der bisherigen Schwankung der Aktie.</p>
      </div>
      <div class="card"><h2>Nachrichten</h2>
        ${a.news.length ? `<ul class="news">${a.news.map(n => `<li><span class="tag ${n.tone === 'positiv' ? 'up' : n.tone === 'negativ' ? 'down' : 'mute'}">${n.tone}</span>${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a>` : esc(n.title)}<br><small class="mute">${esc(n.source)} · ${esc(n.date)} · ${esc(n.reason)}</small></li>`).join('')}</ul>` : '<p class="mute">Keine aktuellen Schlagzeilen.</p>'}
      </div>
    </div>
    <div>
      <div class="card tip"><h3>Tipp für Einsteiger</h3><p>${esc(r.beginnerTip)}</p></div>
      <div class="card"><h2>Kennzahlen</h2><div class="kv">
        ${kv('1 Woche', fmtPct(m.change1w))}${kv('1 Monat', fmtPct(m.change1m))}
        ${kv('52-W-Hoch', num(m.high52))}${kv('52-W-Tief', num(m.low52))}
        ${kv('50-Tage-Schnitt', m.sma50 ? num(m.sma50) : 'n. v.')}${kv('200-Tage-Schnitt', m.sma200 ? num(m.sma200) : 'n. v.')}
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
  const draw = () => drawChart(svg, data, range);
  const ro = new ResizeObserver(draw); ro.observe(svg);
  app.querySelectorAll<HTMLButtonElement>('.ranges button').forEach(b => b.onclick = () => {
    range = +b.dataset.d!; store.set('range', range);
    app.querySelectorAll('.ranges button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });

  const log = chats.get(k) ?? [{ me: false, text: `Hallo! Frag mich etwas zu ${i.name} – z. B. zum Risiko, zu den Nachrichten oder zu Fachbegriffen.` }];
  chats.set(k, log);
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
    store.set('watchlist', watch); detail(k);
  };
}

const kv = (l: string, v: string) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`;

function drawChart(svg: SVGSVGElement, data: StockData, days: number) {
  const all = data.candles.map(c => c.close);
  const n = Math.min(days, all.length);
  const v = all.slice(-n);
  const sma200 = all.map((_, idx) => idx >= 199 ? all.slice(idx - 199, idx + 1).reduce((a, b) => a + b, 0) / 200 : NaN).slice(-n);
  const w = svg.clientWidth || 600, h = svg.clientHeight || 260, padL = 8, padR = 56, pad = 14;
  const vals = [...v, ...sma200.filter(x => !isNaN(x))];
  const min = Math.min(...vals), max = Math.max(...vals);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const sx = (w - padL - padR) / Math.max(1, n - 1), sy = (h - pad * 2) / (max - min || 1);
  const X = (i: number) => padL + i * sx, Y = (y: number) => h - pad - (y - min) * sy;
  const line = v.map((y, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join('');
  let smaPath = '', started = false;
  sma200.forEach((y, i) => { if (isNaN(y)) return; smaPath += `${started ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`; started = true; });
  const ticks = [min, (min + max) / 2, max];
  const dates = data.candles.slice(-n);
  svg.innerHTML = `
    ${ticks.map(t => `<line x1="${padL}" x2="${w - padR}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${w - padR + 6}" y="${Y(t) + 4}" font-size="12" fill="var(--mute)">${num(t, t > 1000 ? 0 : 2)}</text>`).join('')}
    <path d="${line} L${X(n - 1)},${h - pad} L${padL},${h - pad} Z" fill="var(--line2)" opacity=".1"/>
    <path d="${line}" fill="none" stroke="var(--line2)" stroke-width="2.4" stroke-linejoin="round"/>
    ${smaPath ? `<path d="${smaPath}" fill="none" stroke="var(--acc)" stroke-width="1.6" stroke-dasharray="5 4"/>` : ''}
    <circle cx="${X(n - 1)}" cy="${Y(v[n - 1])}" r="4" fill="var(--line2)"/>
    <text x="${padL}" y="${h - 1}" font-size="12" fill="var(--mute)">${esc(dates[0].date)}</text>
    <text x="${w - padR}" y="${h - 1}" font-size="12" fill="var(--mute)" text-anchor="end">${esc(dates[n - 1].date)}</text>`;
}

// ---------- Einstellungen ----------
function settings() {
  app.innerHTML = `
  <section class="hero"><div class="wrap"><h1>Einstellungen</h1><p>Datenquelle und Analyse-Engine sind austauschbar. Heute läuft alles kostenlos im Browser.</p></div></section>
  <section class="sec"><div class="wrap grid2">
    <div>
      <div class="card"><h2>Analyse-Engine</h2>
        ${engines.map(e => `<label class="opt"><input type="radio" name="eng" value="${e.id}" ${e === engine ? 'checked' : ''} ${e.available ? '' : 'disabled'}><span><b>${esc(e.name)}</b><br><span class="mute">${e.available ? 'Erzeugt Briefing, Einschätzung und Antworten aus festen Regeln und Vorlagen.' : 'Vorbereitet, aber noch nicht aktiv. Kommt, sobald die Claude-Anbindung gewünscht ist.'}</span></span></label>`).join('')}
      </div>
      <div class="card"><h2>Daten</h2>
        <p>Aktuelle Quelle: <b>${preview ? 'Beispieldaten (erfunden, nur Vorschau)' : esc(snapshot.source)}</b>, ${snapshot.stocks.length} Werte.</p>
        <p class="mute">Echte Tageskurse kommen aus einer <code>data.json</code>, die das mitgelieferte Skript täglich aus Yahoo Finance erstellt. Du kannst eine solche Datei hier auch direkt laden.</p>
        <input type="file" id="file" accept=".json,application/json" aria-label="data.json laden">
        <p id="ferr" class="err"></p>
        <button id="demo">Oberfläche mit Beispieldaten ansehen</button>
      </div>
    </div>
    <div>
      <div class="card"><h2>Watchlist</h2><p>${watch.length} Werte beobachtet.</p><button id="edit" class="pri">Watchlist bearbeiten</button></div>
      <div class="card"><h2>Hinweis</h2><p class="mute">Diese App gibt keine Anlageberatung. Sie hilft dir, Kursbewegungen, Risiken und Nachrichten einzuordnen.</p></div>
    </div>
  </div></section>`;
  app.querySelectorAll<HTMLInputElement>('input[name=eng]').forEach(r => r.onchange = () => { engine = engines.find(e => e.id === r.value) ?? engines[0]; });
  document.getElementById('edit')!.onclick = openAdd;
  document.getElementById('demo')!.onclick = async () => { use(await new DemoProvider().load()); settings(); };
  document.getElementById('file')!.onchange = async ev => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try { use(validate(JSON.parse(await f.text()))); if (!watch.length) watch = snapshot.stocks.slice(0, 6).map(s => s.instrument.symbol); settings(); }
    catch (e) { document.getElementById('ferr')!.textContent = (e as Error).message; }
  };
}

start();

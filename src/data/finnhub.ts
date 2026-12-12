// Sekunden-Live-Kurse für US-Aktien über den kostenlosen Finnhub-WebSocket.
// Der Schlüssel wird nur im Browser des Nutzers gespeichert (Einstellungen).
// Finnhub (kostenlos): bis zu 50 Symbole gleichzeitig, nur US-Börsen.

export type TradeHandler = (sym: string, price: number, time: number) => void;

export class FinnhubLive {
  private ws: WebSocket | null = null;
  private subs = new Set<string>();
  private retry = 0;
  private timer = 0;
  status: 'aus' | 'verbinde' | 'live' | 'fehler' = 'aus';
  onStatus: (s: FinnhubLive['status']) => void = () => {};

  constructor(private token: string, private onTrade: TradeHandler) {}

  start() {
    if (!this.token) return;
    this.set('verbinde');
    const ws = new WebSocket(`wss://ws.finnhub.io?token=${encodeURIComponent(this.token)}`);
    this.ws = ws;
    ws.onopen = () => { this.retry = 0; this.set('live'); for (const s of this.subs) this.send('subscribe', s); };
    ws.onmessage = ev => {
      try {
        const m = JSON.parse(ev.data);
        if (m.type === 'trade') {
          const last = new Map<string, { p: number; t: number }>();
          for (const t of m.data ?? []) last.set(t.s, { p: t.p, t: t.t });
          for (const [s, x] of last) this.onTrade(s, x.p, x.t);
        } else if (m.type === 'error') { this.set('fehler'); }
      } catch { /* ignorieren */ }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.set(this.status === 'fehler' ? 'fehler' : 'verbinde');
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.start(), Math.min(30000, 2000 * 2 ** this.retry++));
    };
  }

  stop() { clearTimeout(this.timer); const w = this.ws; this.ws = null; w?.close(); this.set('aus'); }

  /** Gewünschte Symbole setzen (max. 50). */
  watch(symbols: string[]) {
    const want = new Set(symbols.slice(0, 50));
    for (const s of this.subs) if (!want.has(s)) { this.send('unsubscribe', s); this.subs.delete(s); }
    for (const s of want) if (!this.subs.has(s)) { this.subs.add(s); this.send('subscribe', s); }
  }

  private send(type: string, symbol: string) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type, symbol }));
  }
  private set(s: FinnhubLive['status']) { this.status = s; this.onStatus(s); }
}

/** Yahoo-Symbol → Finnhub-Symbol (nur US-Werte ohne Börsen-Endung). */
export const usSymbol = (s: string) => (/^[A-Z]{1,5}(-[A-Z])?$/.test(s) ? s.replace('-', '.') : null);

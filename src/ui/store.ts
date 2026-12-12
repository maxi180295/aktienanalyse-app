// Kleine Speicher-Schicht. Im Browser localStorage; auf iOS später Capacitor Preferences.
export const store = {
  get<T>(key: string, fallback: T): T {
    try { const v = localStorage.getItem('aa.' + key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
  },
  set(key: string, value: unknown) {
    try { localStorage.setItem('aa.' + key, JSON.stringify(value)); } catch { /* nicht verfügbar */ }
  },
};

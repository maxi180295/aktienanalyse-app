import { describe, it, expect } from 'vitest';
import { maxDrawdown, rsi, sma, volatility, pctChange } from './indicators';
import { scoreHeadline } from './news';
import { analyze } from './analysis';
import { RuleEngine } from './rule-engine';
import { DemoProvider } from '../data/provider';

describe('Kennzahlen', () => {
  it('SMA und Veränderung', () => {
    expect(sma([1, 2, 3, 4], 2)).toBe(3.5);
    expect(sma([1], 2)).toBeNull();
    expect(pctChange(100, 110)).toBeCloseTo(10);
  });
  it('RSI: nur Anstiege = 100, nur Rückgänge = 0', () => {
    expect(rsi(Array.from({ length: 30 }, (_, i) => i + 1))).toBe(100);
    expect(rsi(Array.from({ length: 30 }, (_, i) => 30 - i))).toBeCloseTo(0);
  });
  it('Max. Rückschlag', () => {
    expect(maxDrawdown([100, 120, 60, 130])).toBeCloseTo(-50);
  });
  it('Volatilität konstanter Kurs = 0', () => {
    expect(volatility([5, 5, 5, 5, 5])).toBe(0);
  });
});

describe('News-Bewertung', () => {
  it('erkennt Ton', () => {
    expect(scoreHeadline({ title: 'SAP hebt Prognose an und übertrifft Erwartungen', source: 'x', date: '' }).tone).toBe('positiv');
    expect(scoreHeadline({ title: 'Company issues profit warning, shares plunge', source: 'x', date: '' }).tone).toBe('negativ');
    expect(scoreHeadline({ title: 'Hauptversammlung am Dienstag', source: 'x', date: '' }).tone).toBe('neutral');
  });
});

describe('Analyse mit Demo-Daten', async () => {
  const snap = await new DemoProvider().load();
  it('liefert für alle Werte gültige Ergebnisse', async () => {
    const eng = new RuleEngine();
    for (const s of snap.stocks) {
      const a = analyze(s);
      expect(a.risk.level).toBeGreaterThanOrEqual(1);
      expect(a.risk.level).toBeLessThanOrEqual(5);
      expect(Number.isFinite(a.metrics.volatility)).toBe(true);
      expect(a.signal.score).toBeGreaterThanOrEqual(-100);
      expect(a.signal.factors).toHaveLength(5);
      const r = await eng.report({ instrument: s.instrument, analysis: a });
      expect(r.outlook).toHaveLength(3);
      expect(await eng.answer('Soll ich kaufen?', { instrument: s.instrument, analysis: a })).toContain('Regel-Signal');
    }
  });
});

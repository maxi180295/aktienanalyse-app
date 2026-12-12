// Einfache, regelbasierte Bewertung von Schlagzeilen (Deutsch + Englisch).
// Platzhalter für eine spätere KI-Bewertung – gleiche Schnittstelle.
import type { NewsItem, ScoredNews, Tone } from './types';

const POS: [string, number][] = [
  ['übertrifft', 1], ['über erwartung', 1], ['rekord', 0.8], ['hebt prognose', 1], ['erhöht prognose', 1],
  ['anhebung', 0.6], ['kaufempfehlung', 0.7], ['hochgestuft', 0.8], ['wachstum', 0.5], ['gewinnsprung', 1],
  ['dividende erhöht', 0.8], ['auftrag', 0.5], ['übernahme', 0.3], ['erholung', 0.5], ['stark', 0.4],
  ['beats', 1], ['record', 0.8], ['raises guidance', 1], ['upgrade', 0.8], ['surge', 0.8], ['soar', 0.8],
  ['rally', 0.6], ['growth', 0.5], ['buyback', 0.6], ['rückkauf', 0.6], ['strong', 0.4], ['outperform', 0.7],
];
const NEG: [string, number][] = [
  ['verfehlt', 1], ['unter erwartung', 1], ['senkt prognose', 1], ['gewinnwarnung', 1.2], ['abgestuft', 0.8],
  ['verlust', 0.6], ['klage', 0.6], ['ermittlung', 0.7], ['rückruf', 0.7], ['stellenabbau', 0.5], ['einbruch', 0.9],
  ['kursrutsch', 0.9], ['schwach', 0.5], ['zölle', 0.5], ['sanktion', 0.6], ['streik', 0.5], ['risiko', 0.3],
  ['misses', 1], ['cuts guidance', 1], ['profit warning', 1.2], ['downgrade', 0.8], ['lawsuit', 0.6], ['probe', 0.6],
  ['recall', 0.7], ['layoffs', 0.5], ['plunge', 0.9], ['slump', 0.8], ['tariff', 0.5], ['weak', 0.5], ['fine', 0.4],
];

export function scoreHeadline(item: NewsItem): ScoredNews {
  const t = ' ' + item.title.toLowerCase() + ' ';
  let score = 0;
  const hits: string[] = [];
  for (const [w, s] of POS) if (t.includes(w)) { score += s; hits.push('+' + w); }
  for (const [w, s] of NEG) if (t.includes(w)) { score -= s; hits.push('−' + w); }
  score = Math.max(-1, Math.min(1, score));
  const tone: Tone = score > 0.25 ? 'positiv' : score < -0.25 ? 'negativ' : 'neutral';
  const reason = hits.length ? 'Signalwörter: ' + hits.join(', ') : 'Keine klaren Signalwörter';
  return { ...item, tone, score, reason };
}

export function overallTone(items: ScoredNews[]): Tone {
  if (!items.length) return 'neutral';
  const avg = items.reduce((a, n) => a + n.score, 0) / items.length;
  return avg > 0.15 ? 'positiv' : avg < -0.15 ? 'negativ' : 'neutral';
}

// Regelbasierte Text-Engine: erzeugt Briefings, Einschätzungen und Antworten aus Vorlagen.
import type { BriefingText, StockContext, TextEngine } from './engine';
import type { Report } from './types';
import { fmtPct, volWord } from './analysis';

const num = (x: number, d = 2) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

export class RuleEngine implements TextEngine {
  readonly id = 'regeln';
  readonly name = 'Regelbasiert (kostenlos, offline)';
  readonly available = true;

  async report({ instrument: i, analysis: a }: StockContext): Promise<Report> {
    const m = a.metrics;
    const dir = m.change1d > 0.3 ? 'steigt' : m.change1d < -0.3 ? 'fällt' : 'bewegt sich kaum';
    const headline = `Signal „${a.signal.label}“: ${i.name} ${dir} (${fmtPct(m.change1d)}), ${a.trend.label}, Risiko ${a.risk.label.toLowerCase()}`;

    const summary = [
      `${i.name} schloss zuletzt bei ${num(m.last)} ${i.currency}.`,
      `Über einen Monat gerechnet ${m.change1m >= 0 ? 'ein Plus' : 'ein Minus'} von ${fmtPct(m.change1m).replace(/^[+−]/, '')}, über ein Jahr ${fmtPct(m.change1y)}.`,
      a.trend.explanation,
      a.news.length ? `Die Nachrichtenlage ist ${a.newsTone}.` : '',
    ].filter(Boolean).join(' ');

    const riskText = `Risikostufe ${a.risk.level} von 5 (${a.risk.label}). ` + a.risk.reasons.join(' ');

    const outlook = scenarios(a);
    const beginnerTip = tip(a, i.kind);
    return { headline, summary, riskText, outlook, beginnerTip };
  }

  async briefing(all: StockContext[]): Promise<BriefingText> {
    if (!all.length) return { headline: 'Deine Watchlist ist leer', paragraphs: ['Füge Aktien hinzu, um ein tägliches Briefing zu bekommen.'] };
    const sorted = [...all].sort((x, y) => y.analysis.metrics.change1d - x.analysis.metrics.change1d);
    const avg = all.reduce((s, c) => s + c.analysis.metrics.change1d, 0) / all.length;
    const up = all.filter(c => c.analysis.metrics.change1d > 0).length;
    const mood = avg > 0.7 ? 'freundlicher Tag' : avg > 0.1 ? 'leicht positiver Tag' : avg < -0.7 ? 'schwacher Tag' : avg < -0.1 ? 'leicht negativer Tag' : 'ruhiger Tag';
    const best = sorted[0], worst = sorted[sorted.length - 1];
    const p: string[] = [];
    p.push(`${up} von ${all.length} Werten deiner Watchlist liegen im Plus, im Schnitt ${fmtPct(avg)}.`);
    if (all.length > 1) p.push(`Stärkster Wert: ${best.instrument.name} (${fmtPct(best.analysis.metrics.change1d)}). Schwächster: ${worst.instrument.name} (${fmtPct(worst.analysis.metrics.change1d)}).`);
    const risky = all.filter(c => c.analysis.risk.level >= 4);
    if (risky.length) p.push(`Erhöhtes Risiko derzeit bei: ${risky.map(c => c.instrument.name).join(', ')}.`);
    const neg = all.filter(c => c.analysis.newsTone === 'negativ');
    if (neg.length) p.push(`Negative Schlagzeilen bei: ${neg.map(c => c.instrument.name).join(', ')} – lohnt einen Blick in die Details.`);
    p.push('Tagesbewegungen von 1–2 % sind bei Aktien normal. Wichtiger als ein einzelner Tag ist die Richtung über Monate.');
    return { headline: `Ein ${mood} für deine Watchlist`, paragraphs: p };
  }

  async answer(q: string, { instrument: i, analysis: a }: StockContext): Promise<string> {
    const s = q.toLowerCase();
    const m = a.metrics;
    const has = (...w: string[]) => w.some(x => s.includes(x));

    if (has('kaufen', 'verkaufen', 'einsteigen', 'investieren', 'soll ich', 'empfehl', 'signal')) {
      const g = a.signal;
      return `Das Regel-Signal für ${i.name} lautet „${g.label}“ (${g.score > 0 ? '+' : ''}${g.score} von ±100 Punkten). Gründe: ` +
        g.factors.map(f => `${f.name} ${f.points > 0 ? '+' : ''}${f.points} (${f.text})`).join('; ') +
        `. Das Signal fasst Kursdaten und Schlagzeilen nach festen Regeln zusammen – es kennt weder deine finanzielle Lage noch die Firmenbilanz. ` +
        `Faustregeln für Einsteiger: nur Geld anlegen, das man länger nicht braucht, in Teilen kaufen und breit streuen.`;
    }
    if (has('warum', 'gefallen', 'gestiegen', 'fällt', 'steigt'))
      return `Heute ${fmtPct(m.change1d)}, diese Woche ${fmtPct(m.change1w)}. ` +
        (a.news.length ? `Mögliche Gründe aus den Schlagzeilen: ${a.news.slice(0, 2).map(n => `„${n.title}“ (${n.tone})`).join('; ')}. ` : '') +
        `Oft bewegt sich auch der Gesamtmarkt mit – ohne konkrete Meldung ist eine einzelne Tagesbewegung meist kein Grund zur Sorge.`;
    if (has('risiko', 'gefährlich', 'sicher', 'verlust'))
      return `Risikostufe ${a.risk.level}/5 (${a.risk.label}). ${a.risk.reasons.join(' ')}`;
    if (has('rsi'))
      return `Der RSI (Relative-Stärke-Index) misst, wie stark die Gewinne gegenüber den Verlusten der letzten 14 Tage waren, auf einer Skala von 0 bis 100. Über 70 gilt als „heiß gelaufen“, unter 30 als „überverkauft“. ${i.name} liegt bei ${m.rsi14?.toFixed(0) ?? 'n. v.'}.`;
    if (has('volatil', 'schwank'))
      return `Volatilität misst, wie stark ein Kurs schwankt. ${i.name} liegt bei ${m.volatility.toFixed(0)} % pro Jahr – ${volWord(m.volatility)}. Zum Vergleich: Ein breiter Welt-ETF liegt oft bei 12–18 %.`;
    if (has('durchschnitt', 'sma', '200', 'trend'))
      return `${a.trend.explanation} 50-Tage-Schnitt: ${m.sma50 ? num(m.sma50) : 'n. v.'}, 200-Tage-Schnitt: ${m.sma200 ? num(m.sma200) : 'n. v.'} ${i.currency}. Viele Anleger nutzen den 200-Tage-Schnitt als groben Trend-Kompass.`;
    if (has('dividend'))
      return i.dividendYield ? `Die Dividendenrendite liegt bei etwa ${num(i.dividendYield, 1)} % pro Jahr (Schätzwert, kann sich ändern). Die Dividende ist ein Gewinnanteil, den das Unternehmen an Aktionäre ausschüttet.` :
        `Für ${i.name} liegen mir keine Dividendendaten vor. Die Dividende ist ein Gewinnanteil, den das Unternehmen an Aktionäre ausschüttet.`;
    if (has('ausblick', 'zukunft', 'prognose', 'wird', 'morgen'))
      return `Niemand kann Kurse sicher vorhersagen. Ich zeige deshalb Szenarien statt Prognosen: ` + scenarios(a).map(x => `${x.title}: ${x.text}`).join(' ');
    if (has('etf'))
      return `Ein ETF ist ein Fonds, der einen Index nachbildet, z. B. 1.500 Firmen weltweit. Dadurch verteilt sich das Risiko auf viele Unternehmen. ${i.kind === 'ETF' ? `${i.name} ist ein solcher ETF.` : `${i.name} ist dagegen eine Einzelaktie.`}`;
    if (has('news', 'nachricht', 'meldung'))
      return a.news.length ? a.news.slice(0, 4).map(n => `• ${n.title} (${n.source}, ${n.tone})`).join('\n') : 'Für diesen Wert liegen keine aktuellen Schlagzeilen vor.';
    if (has('hoch', 'tief', '52'))
      return `52-Wochen-Spanne: ${num(m.low52)} bis ${num(m.high52)} ${i.currency}. Aktuell ${num(m.last)} – das sind ${((m.last - m.low52) / (m.high52 - m.low52 || 1) * 100).toFixed(0)} % des Weges vom Tief zum Hoch.`;

    return `Das kann ich im kostenlosen Regelmodus noch nicht beantworten. Probier z. B.: „Wie riskant ist die Aktie?“, „Warum ist sie gefallen?“, „Was ist der RSI?“, „Gibt es eine Dividende?“ oder „Wie ist der Ausblick?“. Freie Fragen kann später die KI-Anbindung beantworten.`;
  }
}

function scenarios(a: StockContext['analysis']) {
  const m = a.metrics;
  // Typische Schwankungsbreite für ~3 Monate aus der Volatilität (1 Standardabweichung)
  const band = m.volatility * Math.sqrt(0.25);
  const lo = m.last * (1 - band / 100), hi = m.last * (1 + band / 100);
  const pos = a.trend.label === 'Aufwärtstrend' ? 'Der Aufwärtstrend setzt sich fort' : a.trend.label === 'Abwärtstrend' ? 'Der Abwärtstrend dreht' : 'Der Kurs bricht nach oben aus';
  const neg = a.trend.label === 'Abwärtstrend' ? 'Der Abwärtstrend hält an' : 'Rücksetzer, z. B. durch schwache Zahlen oder einen schwachen Gesamtmarkt';
  return [
    { title: 'Positives Szenario', text: `${pos}; Bereich um ${num(hi)} wäre in drei Monaten im üblichen Rahmen.` },
    { title: 'Neutrales Szenario', text: `Der Kurs bleibt grob zwischen ${num(lo)} und ${num(hi)} – das ist die normale Schwankungsbreite für drei Monate.` },
    { title: 'Negatives Szenario', text: `${neg}; ein Rückgang Richtung ${num(lo)} oder tiefer ist möglich.` },
  ];
}

function tip(a: StockContext['analysis'], kind: string): string {
  if (kind === 'ETF') return 'ETFs eignen sich für Einsteiger oft als Basis, weil sie das Risiko auf viele Firmen verteilen.';
  if (a.risk.level >= 4) return 'Hohe Schwankungen bedeuten: Kurzfristig sind auch große Verluste möglich. Einzelaktien mit hohem Risiko nur als kleinen Teil des Depots halten.';
  if (a.metrics.rsi14 !== null && a.metrics.rsi14 > 70) return 'Nach starken Anstiegen kommt es häufig zu Verschnaufpausen. Wer kaufen möchte, kann in mehreren Schritten einsteigen.';
  if (a.trend.label === 'Abwärtstrend') return '„Fallende Messer nicht greifen“: Ein günstiger Kurs allein ist kein Kaufgrund – erst den Grund für den Rückgang verstehen.';
  return 'Achte auf die langfristige Entwicklung und streue dein Geld auf mehrere Werte und Branchen.';
}

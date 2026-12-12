// "Text-Engine": formuliert aus der Analyse verständliche Texte und beantwortet Rückfragen.
// Austauschbar: heute regelbasiert (kostenlos), später z. B. Claude über ein eigenes Backend.
import type { Analysis, Instrument, Report } from './types';

export interface StockContext { instrument: Instrument; analysis: Analysis }

export interface BriefingText { headline: string; paragraphs: string[] }

export interface TextEngine {
  readonly id: string;
  readonly name: string;
  readonly available: boolean;
  report(ctx: StockContext): Promise<Report>;
  answer(question: string, ctx: StockContext): Promise<string>;
  briefing(all: StockContext[]): Promise<BriefingText>;
}

/**
 * Platzhalter für die spätere KI-Anbindung.
 * Wichtig: Der API-Schlüssel gehört NIE in die App selbst, sondern auf einen kleinen Server
 * (z. B. Cloudflare Worker), den die App aufruft. Siehe README → "KI später einschalten".
 */
export class ClaudeEngine implements TextEngine {
  readonly id = 'claude';
  readonly name = 'Claude (später, kostenpflichtig)';
  readonly available = false;
  constructor(private endpoint?: string) {}
  private notYet(): never {
    throw new Error('Die KI-Anbindung ist noch nicht eingerichtet' + (this.endpoint ? '' : ' (kein Server hinterlegt)') + '.');
  }
  async report(): Promise<Report> { return this.notYet(); }
  async answer(): Promise<string> { return this.notYet(); }
  async briefing(): Promise<BriefingText> { return this.notYet(); }
}

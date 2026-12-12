// "Text-Engine": formuliert aus der Analyse verständliche Texte und beantwortet Rückfragen.
// Austauschbar: heute regelbasiert (kostenlos), später z. B. Claude über ein eigenes Backend.
import type { Analysis, Instrument, Report, Tone } from './types';

export interface StockContext { instrument: Instrument; analysis: Analysis }

export interface BriefingText { headline: string; paragraphs: string[] }

/** Kurzinfo je Wert für das Tagesbriefing (aus der Übersicht, ohne Kurshistorie). */
export interface BriefItem { name: string; d1: number; risk: number; sig: number; sl: string; newsTone: Tone }
export interface BriefIndex { n: string; d1: number }

export interface TextEngine {
  readonly id: string;
  readonly name: string;
  readonly available: boolean;
  report(ctx: StockContext): Promise<Report>;
  answer(question: string, ctx: StockContext): Promise<string>;
  briefing(watch: BriefItem[], indices?: BriefIndex[]): Promise<BriefingText>;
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

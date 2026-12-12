// Auswahl bekannter Werte aus DE, EU, US und Asien. Symbole im Yahoo-Format.
// "start" ist nur ein grober Startwert für die Demo-Daten.
import type { Instrument } from '../core/types';

export interface UniverseEntry extends Instrument { start: number; vol: number }

export const UNIVERSE: UniverseEntry[] = [
  { symbol: 'EUNL.DE', name: 'iShares Core MSCI World ETF', market: 'EU', currency: 'EUR', sector: 'Welt-ETF', kind: 'ETF', start: 100, vol: 14 },
  { symbol: 'SAP.DE', name: 'SAP', market: 'DE', currency: 'EUR', sector: 'Software', kind: 'Aktie', dividendYield: 1.0, start: 240, vol: 26 },
  { symbol: 'SIE.DE', name: 'Siemens', market: 'DE', currency: 'EUR', sector: 'Industrie', kind: 'Aktie', dividendYield: 2.3, start: 210, vol: 24 },
  { symbol: 'ALV.DE', name: 'Allianz', market: 'DE', currency: 'EUR', sector: 'Versicherung', kind: 'Aktie', dividendYield: 4.2, start: 340, vol: 18 },
  { symbol: 'DTE.DE', name: 'Deutsche Telekom', market: 'DE', currency: 'EUR', sector: 'Telekommunikation', kind: 'Aktie', dividendYield: 3.0, start: 30, vol: 17 },
  { symbol: 'RHM.DE', name: 'Rheinmetall', market: 'DE', currency: 'EUR', sector: 'Rüstung', kind: 'Aktie', dividendYield: 0.5, start: 1500, vol: 48 },
  { symbol: 'ASML.AS', name: 'ASML', market: 'EU', currency: 'EUR', sector: 'Halbleiter', kind: 'Aktie', dividendYield: 1.0, start: 700, vol: 36 },
  { symbol: 'MC.PA', name: 'LVMH', market: 'EU', currency: 'EUR', sector: 'Luxusgüter', kind: 'Aktie', dividendYield: 2.2, start: 580, vol: 30 },
  { symbol: 'NOVO-B.CO', name: 'Novo Nordisk', market: 'EU', currency: 'DKK', sector: 'Pharma', kind: 'Aktie', dividendYield: 2.8, start: 400, vol: 42 },
  { symbol: 'AAPL', name: 'Apple', market: 'US', currency: 'USD', sector: 'Technologie', kind: 'Aktie', dividendYield: 0.4, start: 230, vol: 27 },
  { symbol: 'MSFT', name: 'Microsoft', market: 'US', currency: 'USD', sector: 'Software', kind: 'Aktie', dividendYield: 0.7, start: 450, vol: 24 },
  { symbol: 'NVDA', name: 'NVIDIA', market: 'US', currency: 'USD', sector: 'Halbleiter', kind: 'Aktie', dividendYield: 0.03, start: 140, vol: 50 },
  { symbol: 'AMZN', name: 'Amazon', market: 'US', currency: 'USD', sector: 'Handel & Cloud', kind: 'Aktie', start: 200, vol: 32 },
  { symbol: 'KO', name: 'Coca-Cola', market: 'US', currency: 'USD', sector: 'Getränke', kind: 'Aktie', dividendYield: 2.9, start: 68, vol: 15 },
  { symbol: '7203.T', name: 'Toyota', market: 'ASIA', currency: 'JPY', sector: 'Auto', kind: 'Aktie', dividendYield: 3.0, start: 2800, vol: 30 },
  { symbol: '2330.TW', name: 'TSMC', market: 'ASIA', currency: 'TWD', sector: 'Halbleiter', kind: 'Aktie', dividendYield: 1.5, start: 1000, vol: 34 },
  { symbol: '9988.HK', name: 'Alibaba', market: 'ASIA', currency: 'HKD', sector: 'Handel & Cloud', kind: 'Aktie', dividendYield: 1.0, start: 110, vol: 45 },
];

export const DEFAULT_WATCHLIST = ['EUNL.DE', 'SAP.DE', 'ALV.DE', 'ASML.AS', 'AAPL', 'NVDA', '7203.T'];

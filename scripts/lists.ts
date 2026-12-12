// Aktien-Universum. Wird beim vollständigen Lauf um S&P 500 und Nasdaq-100 aus Wikipedia ergänzt.
// Symbole im Yahoo-Format. Nicht (mehr) existierende Symbole werden beim Abruf einfach übersprungen.
export interface Group { name: string; market: 'DE' | 'EU' | 'US' | 'ASIA'; symbols: string[] }

export const INDICES: [string, string][] = [
  ['^GDAXI', 'DAX'], ['^STOXX50E', 'Euro Stoxx 50'], ['^GSPC', 'S&P 500'], ['^IXIC', 'Nasdaq'], ['^N225', 'Nikkei 225'], ['^HSI', 'Hang Seng'],
];

export const GROUPS: Group[] = [
  { name: 'DAX', market: 'DE', symbols: 'ADS AIR ALV BAS BAYN BEI BMW BNR CBK CON DTG DBK DB1 DHL DTE EOAN FRE FME G1A HNR1 HEI HEN3 IFX MBG MRK MTX MUV2 P911 PAH3 QIA RHM RWE SAP SRT3 SIE ENR SHL SY1 VNA VOW3 ZAL'.split(' ').map(s => s + '.DE') },
  { name: 'MDAX', market: 'DE', symbols: 'AIXA BOSS LEG LHA PUM TKA EVK FRA HAG KGX NDX1 RAA TLX UTDI WCH JEN EVD FNTN G24 HOT KBX LXS NEM RRTL SDF TEG TMV AG1 AT1 BC8 DWNI FPE3 GBF HLE OSR R3NK SAX TUI1 8TRA DHER IOS KRN SIX2 RENK'.split(' ').map(s => s + '.DE') },
  { name: 'Europa', market: 'EU', symbols: ['ASML.AS', 'INGA.AS', 'ADYEN.AS', 'PRX.AS', 'WKL.AS', 'AD.AS', 'HEIA.AS', 'MC.PA', 'TTE.PA', 'SAN.PA', 'OR.PA', 'SU.PA', 'AI.PA', 'AIR.PA', 'BNP.PA', 'CS.PA', 'DG.PA', 'EL.PA', 'RMS.PA', 'KER.PA', 'SAF.PA', 'BN.PA', 'RI.PA', 'SGO.PA', 'ITX.MC', 'SAN.MC', 'IBE.MC', 'BBVA.MC', 'ENEL.MI', 'ENI.MI', 'ISP.MI', 'UCG.MI', 'RACE.MI', 'STLAM.MI', 'ABI.BR', 'NOKIA.HE', 'NOVO-B.CO', 'NESN.SW', 'ROG.SW', 'NOVN.SW', 'UBSG.SW', 'ZURN.SW', 'ABBN.SW', 'SHEL.L', 'AZN.L', 'HSBA.L', 'ULVR.L', 'BP.L', 'GSK.L', 'RIO.L', 'VOD.L', 'BARC.L', 'VOLV-B.ST', 'ERIC-B.ST', 'ATCO-A.ST', 'EUNL.DE', 'VWCE.DE'] },
  { name: 'USA', market: 'US', symbols: ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'BRK-B', 'AVGO', 'JPM', 'LLY', 'V', 'MA', 'UNH', 'XOM', 'JNJ', 'WMT', 'PG', 'HD', 'COST', 'KO', 'PEP', 'NFLX', 'ADBE', 'CRM', 'ORCL', 'AMD', 'INTC', 'CSCO', 'MCD', 'DIS', 'NKE', 'BA', 'PFE', 'MRK', 'ABBV', 'CVX', 'BAC', 'GS', 'PLTR'] },
  { name: 'Japan', market: 'ASIA', symbols: '7203 6758 9984 6861 8306 9983 6501 8035 7974 4063 9432 8058 8031 6098 4502 7267 6902 6367 7741 6954 8316 8766 4568 6981 7011 6857 9433 4661 2914 7751'.split(' ').map(s => s + '.T') },
  { name: 'Hongkong/China', market: 'ASIA', symbols: '0700 9988 3690 1810 1299 0939 1398 0005 0388 2318 0941 9618 1211 9999 2020 0883 0016 0001 0027 1024 9888 2269'.split(' ').map(s => s + '.HK') },
  { name: 'Asien sonstige', market: 'ASIA', symbols: ['2330.TW', '2317.TW', '2454.TW', '005930.KS', '000660.KS', '005380.KS', 'RELIANCE.NS', 'TCS.NS', 'INFY.NS', 'HDFCBANK.NS'] },
];

export const SECTORS: Record<string, string> = {
  'SAP.DE': 'Software', 'SIE.DE': 'Industrie', 'ALV.DE': 'Versicherung', 'DTE.DE': 'Telekom', 'RHM.DE': 'Rüstung', 'ASML.AS': 'Halbleiter',
  'MC.PA': 'Luxusgüter', 'NOVO-B.CO': 'Pharma', 'EUNL.DE': 'Welt-ETF', 'VWCE.DE': 'Welt-ETF', '7203.T': 'Auto', '2330.TW': 'Halbleiter', '9988.HK': 'Handel & Cloud',
};

const GICS: Record<string, string> = {
  'Information Technology': 'Technologie', 'Health Care': 'Gesundheit', 'Financials': 'Finanzen', 'Consumer Discretionary': 'Konsum (zyklisch)',
  'Communication Services': 'Kommunikation', 'Industrials': 'Industrie', 'Consumer Staples': 'Basiskonsum', 'Energy': 'Energie',
  'Utilities': 'Versorger', 'Real Estate': 'Immobilien', 'Materials': 'Rohstoffe',
};

/** S&P 500 und Nasdaq-100 aus Wikipedia (mit Branche). Bei Fehler: leere Liste. */
export async function wikiUS(): Promise<{ symbol: string; name: string; sector: string; group: string }[]> {
  const out: { symbol: string; name: string; sector: string; group: string }[] = [];
  const strip = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#160;|&nbsp;/g, ' ').trim();
  for (const [url, group, tableId] of [
    ['https://en.wikipedia.org/wiki/List_of_S%26P_500_companies', 'S&P 500', 'constituents'],
    ['https://en.wikipedia.org/wiki/Nasdaq-100', 'Nasdaq-100', 'constituents'],
  ] as const) {
    try {
      const html = await (await fetch(url, { headers: { 'User-Agent': 'aktienanalyse-prototyp/0.3' } })).text();
      const start = html.indexOf(`id="${tableId}"`);
      if (start < 0) continue;
      const table = html.slice(start, html.indexOf('</table>', start));
      const rows = table.split(/<tr[^>]*>/).slice(1).map(r => r.split(/<t[dh][^>]*>/).slice(1).map(strip));
      const head = rows[0].map(h => h.toLowerCase());
      const iS = head.findIndex(h => h === 'symbol' || h === 'ticker');
      const iN = head.findIndex(h => h === 'security' || h === 'company');
      const iG = head.findIndex(h => h.startsWith('gics sector') || h === 'icb industry[14]' || h.includes('sector') || h.includes('industry'));
      for (const r of rows.slice(1)) {
        const sym = r[iS]?.replace(/\./g, '-');
        if (sym && /^[A-Z-]{1,6}$/.test(sym)) out.push({ symbol: sym, name: r[iN] ?? sym, sector: GICS[r[iG]] ?? r[iG] ?? '', group });
      }
    } catch (e) { console.warn('Wikipedia fehlgeschlagen:', group, (e as Error).message); }
  }
  return out;
}

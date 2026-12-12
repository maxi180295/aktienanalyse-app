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

export const SECTORS: Record<string, string> = {};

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

// Branchen für die Werte außerhalb des S&P 500 (dort kommt die Branche aus Wikipedia).
const SECTOR_LIST: Record<string, string> = {
  'Technologie': 'SAP.DE IFX.DE AIXA.DE NDX1.DE JEN.DE NEM.DE TMV.DE BC8.DE IOS.DE ASML.AS NOKIA.HE ERIC-B.ST AAPL MSFT NVDA AVGO ADBE CRM ORCL AMD INTC CSCO PLTR 6758.T 6861.T 8035.T 6981.T 6857.T 7751.T 1810.HK 2330.TW 2317.TW 2454.TW 005930.KS 000660.KS TCS.NS INFY.NS',
  'Finanzen': 'ALV.DE CBK.DE DBK.DE DB1.DE HNR1.DE MUV2.DE PAH3.DE TLX.DE AG1.DE INGA.AS ADYEN.AS BNP.PA CS.PA SAN.MC BBVA.MC ISP.MI UCG.MI UBSG.SW ZURN.SW HSBA.L BARC.L BRK-B JPM V MA BAC GS 8306.T 8316.T 8766.T 1299.HK 0939.HK 1398.HK 0005.HK 0388.HK 2318.HK HDFCBANK.NS',
  'Gesundheit': 'BAYN.DE FRE.DE FME.DE MRK.DE QIA.DE SRT3.DE SHL.DE SAN.PA EL.PA NOVO-B.CO ROG.SW NOVN.SW AZN.L GSK.L LLY UNH JNJ PFE MRK ABBV 4502.T 7741.T 4568.T 2269.HK',
  'Konsum (zyklisch)': 'ADS.DE BMW.DE CON.DE MBG.DE P911.DE VOW3.DE ZAL.DE BOSS.DE PUM.DE HLE.DE TUI1.DE DHER.DE MC.PA RMS.PA KER.PA ITX.MC RACE.MI STLAM.MI AMZN TSLA HD MCD NKE 7203.T 9983.T 7267.T 6902.T 4661.T 9988.HK 3690.HK 9618.HK 1211.HK 2020.HK 0027.HK 005380.KS',
  'Basiskonsum': 'BEI.DE HEN3.DE AD.AS HEIA.AS OR.PA BN.PA RI.PA ABI.BR NESN.SW ULVR.L WMT PG COST KO PEP 2914.T',
  'Industrie': 'AIR.DE BNR.DE DTG.DE DHL.DE G1A.DE MTX.DE RHM.DE SIE.DE ENR.DE LHA.DE FRA.DE HAG.DE KGX.DE RAA.DE HOT.DE KBX.DE GBF.DE R3NK.DE 8TRA.DE KRN.DE SIX2.DE RENK.DE WKL.AS SU.PA AIR.PA DG.PA SAF.PA SGO.PA ABBN.SW VOLV-B.ST ATCO-A.ST BA 6501.T 8058.T 8031.T 6098.T 6367.T 6954.T 7011.T 0001.HK',
  'Kommunikation': 'DTE.DE UTDI.DE EVD.DE FNTN.DE G24.DE RRTL.DE SAX.DE PRX.AS VOD.L GOOGL META NFLX DIS 9984.T 7974.T 9432.T 9433.T 0700.HK 0941.HK 9999.HK 1024.HK 9888.HK',
  'Rohstoffe': 'BAS.DE HEI.DE SY1.DE TKA.DE EVK.DE WCH.DE LXS.DE SDF.DE FPE3.DE AI.PA RIO.L 4063.T',
  'Energie': 'TTE.PA ENI.MI SHEL.L BP.L XOM CVX 0883.HK RELIANCE.NS',
  'Versorger': 'EOAN.DE RWE.DE IBE.MC ENEL.MI',
  'Immobilien': 'VNA.DE LEG.DE TEG.DE AT1.DE DWNI.DE 0016.HK',
  'ETF': 'EUNL.DE VWCE.DE',
};
for (const [sec, list] of Object.entries(SECTOR_LIST)) for (const s of list.split(' ')) SECTORS[s] ??= sec;

/** Wechselkurse: Yahoo-Symbol → Währung (Kurs = Einheiten der Währung je 1 EUR). */
export const FX: [string, string][] = [
  ['EURUSD=X', 'USD'], ['EURGBP=X', 'GBP'], ['EURCHF=X', 'CHF'], ['EURJPY=X', 'JPY'], ['EURHKD=X', 'HKD'], ['EURDKK=X', 'DKK'],
  ['EURSEK=X', 'SEK'], ['EURTWD=X', 'TWD'], ['EURKRW=X', 'KRW'], ['EURINR=X', 'INR'], ['EURNOK=X', 'NOK'], ['EURCNY=X', 'CNY'],
];

export interface Currency {
  code: string;
  symbol: string;
  /** Decimal places used when displaying amounts. */
  decimals: number;
  /** e.g. "Japanese Yen" */
  name: string;
}

// Each country (ISO 3166) and the currency it uses (ISO 4217). Names, symbols
// and decimals come from the browser's own Intl data, so this stays a list of
// codes.
const COUNTRY_CURRENCY =
  "AD:EUR AE:AED AF:AFN AG:XCD AL:ALL AM:AMD AO:AOA AR:ARS AT:EUR AU:AUD AZ:AZN BA:BAM BB:BBD BD:BDT " +
  "BE:EUR BF:XOF BG:BGN BH:BHD BI:BIF BJ:XOF BN:BND BO:BOB BR:BRL BS:BSD BT:BTN BW:BWP BY:BYN BZ:BZD " +
  "CA:CAD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CL:CLP CM:XAF CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CY:EUR " +
  "CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP DZ:DZD EC:USD EE:EUR EG:EGP ER:ERN ES:EUR ET:ETB FI:EUR " +
  "FJ:FJD FM:USD FR:EUR GA:XAF GB:GBP GD:XCD GE:GEL GH:GHS GM:GMD GN:GNF GQ:XAF GR:EUR GT:GTQ GW:XOF " +
  "GY:GYD HK:HKD HN:HNL HR:EUR HT:HTG HU:HUF ID:IDR IE:EUR IL:ILS IN:INR IQ:IQD IR:IRR IS:ISK IT:EUR " +
  "JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF KN:XCD KR:KRW KW:KWD KZ:KZT LA:LAK LB:LBP " +
  "LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR LY:LYD MA:MAD MC:EUR MD:MDL ME:EUR MG:MGA " +
  "MH:USD MK:MKD ML:XOF MM:MMK MN:MNT MO:MOP MR:MRU MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN " +
  "NA:NAD NE:XOF NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR NR:AUD NZ:NZD OM:OMR PA:PAB PE:PEN PG:PGK PH:PHP " +
  "PK:PKR PL:PLN PT:EUR PW:USD PY:PYG QA:QAR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG " +
  "SE:SEK SG:SGD SI:EUR SK:EUR SL:SLE SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SY:SYP SZ:SZL " +
  "TD:XAF TG:XOF TH:THB TJ:TJS TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD TV:AUD TW:TWD TZ:TZS UA:UAH " +
  "UG:UGX US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VN:VND VU:VUV WS:WST YE:YER ZA:ZAR ZM:ZMW";

/** Where we choose differently from the standard: nobody budgets in satang. */
const DECIMALS: Record<string, number> = { THB: 0 };

/** Shown first in the picker: where monifes launches, then the dollar. */
export const POPULAR = ["JP", "TH", "US"];

export const DEFAULT_CURRENCY = "JPY";

const cache = new Map<string, Currency>();

/** A currency's display details. Unknown codes fall back to the default. */
export function currencyOf(code: string): Currency {
  const hit = cache.get(code);
  if (hit) return hit;
  try {
    const f = new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" });
    const symbol = f.formatToParts(0).find((p) => p.type === "currency")?.value ?? code;
    const name = (new Intl.DisplayNames(["en"], { type: "currency" }).of(code) ?? code).replace(/\s*\(.*\)$/, "");
    const c = { code, symbol, decimals: DECIMALS[code] ?? f.resolvedOptions().maximumFractionDigits ?? 2, name };
    cache.set(code, c);
    return c;
  } catch {
    return code === DEFAULT_CURRENCY ? { code, symbol: "¥", decimals: 0, name: "Japanese Yen" } : currencyOf(DEFAULT_CURRENCY);
  }
}

/** Whether a code is one we offer (for validating saved data). */
export const isCurrency = (code: unknown): code is string =>
  typeof code === "string" && COUNTRIES().some((c) => c.currency === code);

export interface Country {
  region: string;
  /** In English, e.g. "Japan" */
  name: string;
  currency: string;
  flag: string;
  /** Everything a search can match: names in English, Japanese and Thai, currency name and code. */
  search: string;
  /** The country's names alone (lowercase), to rank "starts with" matches first. */
  names: string[];
}

const flagOf = (region: string) =>
  String.fromCodePoint(...[...region].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));

let countries: Country[] | null = null;

/** Every country and its currency, A–Z by English name. */
export function COUNTRIES(): Country[] {
  if (countries) return countries;
  const names = (locale: string) => new Intl.DisplayNames([locale], { type: "region" });
  const [en, ja, th] = [names("en"), names("ja"), names("th")];
  countries = COUNTRY_CURRENCY.split(" ")
    .map((pair) => {
      const [region, currency] = pair.split(":");
      const c = currencyOf(currency);
      const name = en.of(region) ?? region;
      const names = [name, ja.of(region) ?? "", th.of(region) ?? ""].map((n) => n.toLowerCase());
      return {
        names,
        region,
        name,
        currency,
        flag: flagOf(region),
        search: [...names, c.name, c.code, c.symbol].join(" ").toLowerCase(),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return countries;
}

/** Countries matching a search, those whose name starts with it first. */
export function searchCountries(query: string): Country[] {
  const q = query.trim().toLowerCase();
  const all = COUNTRIES();
  if (!q) return all;
  const hits = all.filter((c) => c.search.includes(q));
  const starts = (c: Country) => c.names.some((n) => n.startsWith(q));
  return [...hits.filter(starts), ...hits.filter((c) => !starts(c))];
}

/** The flag to show for a currency on its own: its namesake country, the EU for the euro. */
export function flagForCurrency(code: string): string {
  if (code === "EUR") return flagOf("EU");
  const all = COUNTRIES();
  const home = all.find((c) => c.currency === code && c.region === code.slice(0, 2));
  return (home ?? all.find((c) => c.currency === code))?.flag ?? "";
}

/** "¥ JPY", or just "CHF" when the symbol is the code itself. */
export const currencyLabel = (c: Currency) => (c.symbol === c.code ? c.code : `${c.symbol} ${c.code}`);

/** Format an amount for display, e.g. 1234 -> "¥1,234". */
export function formatMoney(amount: number, code: string): string {
  const c = currencyOf(code);
  const n = amount.toLocaleString("en-US", {
    minimumFractionDigits: c.decimals,
    maximumFractionDigits: c.decimals,
  });
  return `${c.symbol}${n}`;
}

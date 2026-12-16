/**
 * Country calling codes (ITU-T E.164) and the parsing <talos-phone-number>
 * needs: one table, one lookup each way. Countries that share a code (+1, +7,
 * +44, ...) all list it; reading a number back picks the preferred country
 * when it shares the code, else the first one listed for it.
 */

/** ISO 3166-1 alpha-2 code and calling code, without the "+". */
export interface Country {
  iso: string;
  dial: string;
}

const TABLE =
  "AF93 AL355 DZ213 AS1 AD376 AO244 AI1 AG1 AR54 AM374 AW297 AU61 AT43 AZ994 BS1 BH973 BD880 BB1 BY375 BE32 " +
  "BZ501 BJ229 BM1 BT975 BO591 BA387 BW267 BR55 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 KY1 CF236 TD235 " +
  "CL56 CN86 CO57 KM269 CG242 CD243 CK682 CR506 CI225 HR385 CU53 CW599 CY357 CZ420 DK45 DJ253 DM1 DO1 EC593 EG20 " +
  "SV503 GQ240 ER291 EE372 SZ268 ET251 FK500 FO298 FJ679 FI358 FR33 GF594 PF689 GA241 GM220 GE995 DE49 GH233 " +
  "GI350 GR30 GL299 GD1 GP590 GU1 GT502 GG44 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 " +
  "IE353 IM44 IL972 IT39 JM1 JP81 JE44 JO962 KZ7 KE254 KI686 XK383 KW965 KG996 LA856 LV371 LB961 LS266 LR231 " +
  "LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MH692 MQ596 MR222 MU230 YT262 MX52 FM691 " +
  "MD373 MC377 MN976 ME382 MS1 MA212 MZ258 MM95 NA264 NR674 NP977 NL31 NC687 NZ64 NI505 NE227 NG234 NU683 KP850 " +
  "MK389 MP1 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 PH63 PL48 PT351 PR1 QA974 RE262 RO40 RU7 RW250 " +
  "KN1 LC1 PM508 VC1 WS685 SM378 ST239 SA966 SN221 RS381 SC248 SL232 SG65 SX1 SK421 SI386 SB677 SO252 ZA27 KR82 " +
  "SS211 ES34 LK94 SD249 SR597 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 TL670 TG228 TO676 TT1 TN216 TR90 TM993 " +
  "TC1 TV688 UG256 UA380 AE971 GB44 US1 UY598 UZ998 VU678 VA39 VE58 VN84 VG1 VI1 YE967 ZM260 ZW263";

/** The first country listed for a shared code is the one a bare number reads as. */
const PRIMARY: Record<string, string> = { "1": "US", "7": "RU", "44": "GB", "39": "IT", "262": "RE", "590": "GP", "61": "AU", "47": "NO" };

export const COUNTRIES: readonly Country[] = TABLE.split(" ").map((t) => ({ iso: t.slice(0, 2), dial: t.slice(2) }));

const BY_ISO = new Map(COUNTRIES.map((c) => [c.iso, c]));

/** Countries whose national numbers keep their leading 0 in international form. */
const KEEPS_ZERO = new Set(["IT", "SM", "VA"]);

/** E.164 allows at most 15 digits after the "+". */
export const E164_MAX = 15;
/** Fewer national digits than this is not a phone number. */
export const NATIONAL_MIN = 4;

export function countryOf(iso: string | null | undefined): Country | undefined {
  return iso ? BY_ISO.get(iso.trim().toUpperCase()) : undefined;
}

/**
 * The E.164 form of a national number in `country`: digits only, one trunk
 * prefix 0 dropped (except where it belongs to the number). Empty for no digits.
 */
export function toE164(country: Country, national: string): string {
  let digits = national.replace(/\D/g, "");
  if (!KEEPS_ZERO.has(country.iso)) digits = digits.replace(/^0/, "");
  return digits ? `+${country.dial}${digits}` : "";
}

/**
 * Split an international number ("+31 6 1234", "0031...") into a country and
 * its national digits, by the longest calling code that prefixes it. `prefer`
 * wins among countries that share the code. Null when it is not international
 * or no code matches.
 */
export function fromE164(text: string, prefer?: string | null): { country: Country; national: string } | null {
  const t = text.trim();
  if (!/^(\+|00)/.test(t)) return null;
  const digits = t.replace(/^00/, "").replace(/\D/g, "");
  for (let len = 3; len >= 1; len--) {
    const dial = digits.slice(0, len);
    const matches = COUNTRIES.filter((c) => c.dial === dial);
    if (!matches.length) continue;
    const pick = matches.find((c) => c.iso === prefer?.toUpperCase()) ?? matches.find((c) => c.iso === PRIMARY[dial]) ?? matches[0];
    return { country: pick, national: digits.slice(len) };
  }
  return null;
}

/** The regional-indicator flag for an ISO code. */
export function flagOf(iso: string): string {
  return String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

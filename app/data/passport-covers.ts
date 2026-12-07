/**
 * Cover colours for the illustrated passport booklets in PassportCover.vue.
 *
 * Researched 2026-12-07 for every passport-issuing country: the colour of the
 * CURRENT ordinary passport, sampled from cover photos in each country's
 * Wikipedia passport article and checked against recent redesigns. Entries
 * marked "low confidence" are best guesses where sources disagree.
 *
 * Shared designs are kept as one colour on purpose: the EU's common burgundy
 * (Croatia is the documented exception) and the Andean Community's bordeaux.
 * Photos of the same booklet vary with lighting, and that noise should not
 * show up as two member states with different covers.
 */

export type PassportFoil = "gold" | "silver"

export interface PassportCoverDesign {
  /** Booklet colour. */
  cover: string
  /** Lettering colour on the cover. */
  foil: PassportFoil
}

export const FOIL_COLORS: Record<PassportFoil, string> = {
  gold: "#e0bc5a",
  silver: "#d8dce1",
}

/** Navy is the most common cover worldwide; only used for codes outside the table. */
export const DEFAULT_DESIGN: PassportCoverDesign = { cover: "#1d3157", foil: "gold" }

const EU_BURGUNDY: PassportCoverDesign = { cover: "#6e2230", foil: "gold" }
const ANDEAN_BORDEAUX: PassportCoverDesign = { cover: "#6f2130", foil: "gold" }

const EU_MEMBERS = [
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE",
] as const
const ANDEAN_MEMBERS = ["BO", "CO", "EC", "PE"] as const

const RESEARCHED: Record<string, PassportCoverDesign> = {
  AD: { cover: "#3a1d18", foil: "gold" },
  AE: { cover: "#192948", foil: "gold" },
  AF: { cover: "#21434d", foil: "gold" },
  AG: { cover: "#1f2a45", foil: "gold" },
  AI: { cover: "#1f2532", foil: "gold" },
  AL: { cover: "#4a222f", foil: "gold" },
  AM: { cover: "#7a1f18", foil: "gold" },
  AO: { cover: "#232321", foil: "gold" },
  AR: { cover: "#0a1d39", foil: "gold" },
  AU: { cover: "#272c47", foil: "gold" },
  AZ: { cover: "#0f3d29", foil: "gold" },
  BA: { cover: "#262c3f", foil: "gold" },
  BB: { cover: "#222839", foil: "gold" },
  BD: { cover: "#036248", foil: "gold" },
  BF: { cover: "#0b4809", foil: "gold" },
  BH: { cover: "#9f2c32", foil: "gold" },
  BI: { cover: "#4f8fc4", foil: "gold" },
  BJ: { cover: "#2f5d4e", foil: "gold" },
  BM: { cover: "#1f2532", foil: "gold" },
  BN: { cover: "#ad3a33", foil: "gold" },
  BR: { cover: "#222749", foil: "gold" },
  BS: { cover: "#1f2a3a", foil: "gold" },
  BT: { cover: "#1a2132", foil: "gold" },
  BW: { cover: "#2c2e38", foil: "gold" },
  BY: { cover: "#0e3576", foil: "gold" },
  BZ: { cover: "#212632", foil: "gold" },
  CA: { cover: "#1d2540", foil: "gold" },
  CD: { cover: "#333e5d", foil: "gold" },
  CF: { cover: "#2a4a3c", foil: "gold" },
  CG: { cover: "#23342f", foil: "gold" },
  CH: { cover: "#d1232a", foil: "silver" },
  CI: { cover: "#22361d", foil: "gold" },
  CL: { cover: "#0b1045", foil: "gold" },
  CM: { cover: "#1f3a2c", foil: "gold" },
  CN: { cover: "#7a2530", foil: "gold" },
  CR: { cover: "#1d1c3a", foil: "gold" },
  CU: { cover: "#203465", foil: "gold" },
  CV: { cover: "#0c1f5e", foil: "gold" },
  DJ: { cover: "#2b519a", foil: "gold" },
  DM: { cover: "#2a2928", foil: "gold" },
  DO: { cover: "#1f2f3c", foil: "gold" },
  DZ: { cover: "#073c3b", foil: "gold" },
  EG: { cover: "#1f3a31", foil: "gold" },
  // low confidence: Sahrawi (SADR) passport, limited recognition
  EH: { cover: "#202838", foil: "gold" },
  ER: { cover: "#0e2531", foil: "gold" },
  ET: { cover: "#6e2c4d", foil: "gold" },
  FJ: { cover: "#2f8bd7", foil: "gold" },
  FK: { cover: "#1f2532", foil: "gold" },
  FM: { cover: "#23262c", foil: "gold" },
  FO: { cover: "#1d4a33", foil: "gold" },
  GA: { cover: "#2e5753", foil: "gold" },
  GB: { cover: "#1a2639", foil: "gold" },
  GD: { cover: "#273036", foil: "gold" },
  // low confidence: pre-2025 cover is burgundy; colour of the Oct 2025 redesign not confirmed
  GE: { cover: "#612a2a", foil: "gold" },
  GG: { cover: "#1f2532", foil: "gold" },
  GH: { cover: "#243229", foil: "gold" },
  GI: { cover: "#1f2532", foil: "gold" },
  GL: { cover: "#612439", foil: "gold" },
  GM: { cover: "#294d3a", foil: "gold" },
  GN: { cover: "#1f3a2e", foil: "gold" },
  GQ: { cover: "#395d3e", foil: "gold" },
  GT: { cover: "#1f2d36", foil: "gold" },
  GW: { cover: "#112518", foil: "gold" },
  GY: { cover: "#201f28", foil: "gold" },
  HK: { cover: "#192332", foil: "gold" },
  HN: { cover: "#2f3456", foil: "silver" },
  HR: { cover: "#1f2c4f", foil: "silver" },
  HT: { cover: "#19294c", foil: "gold" },
  ID: { cover: "#237d96", foil: "silver" },
  IL: { cover: "#333a73", foil: "gold" },
  IM: { cover: "#1f2532", foil: "gold" },
  IN: { cover: "#0a0d33", foil: "gold" },
  IQ: { cover: "#2b3561", foil: "gold" },
  IR: { cover: "#3e1c22", foil: "gold" },
  IS: { cover: "#141a52", foil: "gold" },
  JE: { cover: "#1f2532", foil: "gold" },
  JM: { cover: "#1f2b4c", foil: "gold" },
  JO: { cover: "#2b313a", foil: "gold" },
  JP: { cover: "#730913", foil: "gold" },
  KE: { cover: "#5687b6", foil: "silver" },
  KG: { cover: "#162a4d", foil: "gold" },
  KH: { cover: "#591e1e", foil: "gold" },
  KI: { cover: "#181e2a", foil: "gold" },
  KM: { cover: "#172719", foil: "gold" },
  KN: { cover: "#28282b", foil: "gold" },
  KP: { cover: "#2f3245", foil: "silver" },
  KR: { cover: "#1a2e66", foil: "silver" },
  KW: { cover: "#283d7c", foil: "gold" },
  KY: { cover: "#1f2532", foil: "gold" },
  KZ: { cover: "#086e95", foil: "gold" },
  LA: { cover: "#182946", foil: "gold" },
  LB: { cover: "#0e1e39", foil: "gold" },
  LC: { cover: "#262a30", foil: "gold" },
  LI: { cover: "#182647", foil: "gold" },
  LK: { cover: "#2a2f44", foil: "gold" },
  LR: { cover: "#1f3a2a", foil: "gold" },
  LS: { cover: "#0e291a", foil: "gold" },
  LY: { cover: "#1b1e5d", foil: "gold" },
  MA: { cover: "#395036", foil: "gold" },
  MC: { cover: "#54212a", foil: "gold" },
  MD: { cover: "#4d212a", foil: "gold" },
  ME: { cover: "#842b2e", foil: "gold" },
  MG: { cover: "#591b28", foil: "gold" },
  MH: { cover: "#1d2542", foil: "gold" },
  MK: { cover: "#572733", foil: "silver" },
  ML: { cover: "#1e3a26", foil: "gold" },
  MM: { cover: "#9d222b", foil: "gold" },
  MN: { cover: "#d01c2d", foil: "silver" },
  MO: { cover: "#163213", foil: "gold" },
  MR: { cover: "#1f8537", foil: "gold" },
  MS: { cover: "#1f2532", foil: "gold" },
  MU: { cover: "#211e48", foil: "gold" },
  MV: { cover: "#b43a2f", foil: "gold" },
  MW: { cover: "#1f231e", foil: "gold" },
  MX: { cover: "#0f3a2a", foil: "gold" },
  MY: { cover: "#8a171c", foil: "gold" },
  MZ: { cover: "#1e2845", foil: "gold" },
  NA: { cover: "#112926", foil: "gold" },
  NE: { cover: "#2f7a3d", foil: "gold" },
  NG: { cover: "#184c39", foil: "gold" },
  NI: { cover: "#182233", foil: "gold" },
  NO: { cover: "#b5463c", foil: "silver" },
  NP: { cover: "#5a2417", foil: "gold" },
  NR: { cover: "#1d1f4a", foil: "gold" },
  NZ: { cover: "#242529", foil: "silver" },
  OM: { cover: "#6a1e1a", foil: "gold" },
  PA: { cover: "#18153c", foil: "silver" },
  PG: { cover: "#1d2139", foil: "gold" },
  PH: { cover: "#750b0b", foil: "gold" },
  PK: { cover: "#153e2e", foil: "gold" },
  PN: { cover: "#1f2532", foil: "gold" },
  PS: { cover: "#2c2b26", foil: "gold" },
  PW: { cover: "#21202a", foil: "gold" },
  PY: { cover: "#1d2340", foil: "gold" },
  QA: { cover: "#4a1f22", foil: "gold" },
  RS: { cover: "#551927", foil: "gold" },
  RU: { cover: "#7f1d2b", foil: "gold" },
  RW: { cover: "#069bc0", foil: "gold" },
  SA: { cover: "#104432", foil: "gold" },
  SB: { cover: "#2c3d32", foil: "gold" },
  SC: { cover: "#5e262d", foil: "gold" },
  SD: { cover: "#212b31", foil: "gold" },
  SG: { cover: "#a4312a", foil: "gold" },
  SH: { cover: "#1f2532", foil: "gold" },
  SL: { cover: "#1e4834", foil: "gold" },
  SM: { cover: "#0b3f73", foil: "gold" },
  // low confidence: Wikipedia cover photo shows red; ECOWAS standard is green and one PRADO entry says blue
  SN: { cover: "#8f3042", foil: "gold" },
  SO: { cover: "#232959", foil: "gold" },
  SR: { cover: "#191f3a", foil: "gold" },
  SS: { cover: "#283139", foil: "gold" },
  // low confidence: dark brown as photographed; no text source
  ST: { cover: "#3a1c11", foil: "gold" },
  SV: { cover: "#222e3d", foil: "gold" },
  SY: { cover: "#0e3a30", foil: "gold" },
  SZ: { cover: "#282b5c", foil: "silver" },
  TC: { cover: "#1f2532", foil: "gold" },
  TD: { cover: "#1c2c20", foil: "gold" },
  TG: { cover: "#3f7a8c", foil: "gold" },
  TH: { cover: "#512930", foil: "gold" },
  // low confidence: current colour not confirmed: Wikipedia says pre-biometric covers were blue, US State Dept reciprocity page says grey
  TJ: { cover: "#22304d", foil: "gold" },
  TL: { cover: "#5e2130", foil: "gold" },
  TM: { cover: "#13451a", foil: "gold" },
  TN: { cover: "#1f3a33", foil: "gold" },
  TO: { cover: "#14260f", foil: "gold" },
  TR: { cover: "#6d1925", foil: "gold" },
  TT: { cover: "#2a3038", foil: "gold" },
  TV: { cover: "#139ff0", foil: "gold" },
  TW: { cover: "#134d3e", foil: "gold" },
  TZ: { cover: "#1f68bb", foil: "silver" },
  UA: { cover: "#172e59", foil: "gold" },
  UG: { cover: "#096fa9", foil: "gold" },
  US: { cover: "#121b34", foil: "gold" },
  UY: { cover: "#141e3d", foil: "gold" },
  UZ: { cover: "#541a1d", foil: "gold" },
  VA: { cover: "#16483e", foil: "gold" },
  VC: { cover: "#16141e", foil: "gold" },
  VE: { cover: "#262233", foil: "gold" },
  VG: { cover: "#1f2532", foil: "gold" },
  VN: { cover: "#2a2f6a", foil: "gold" },
  VU: { cover: "#2f7a63", foil: "gold" },
  WS: { cover: "#101532", foil: "gold" },
  YE: { cover: "#110f35", foil: "gold" },
  ZA: { cover: "#1d351e", foil: "gold" },
  ZM: { cover: "#293327", foil: "gold" },
  ZW: { cover: "#2c4333", foil: "gold" },
}

/** Territories whose people carry another country's passport. */
const CARRIES_PASSPORT_OF: Record<string, string> = {
  AS: "US",
  AW: "NL",
  AX: "FI",
  BL: "FR",
  CK: "NZ",
  CW: "NL",
  GU: "US",
  MF: "FR",
  MP: "US",
  NC: "FR",
  NF: "AU",
  NU: "NZ",
  PF: "FR",
  PM: "FR",
  PR: "US",
  SX: "NL",
  VI: "US",
  WF: "FR",
}

/** Uninhabited territories: no passport, so nothing to draw but the fallback. */
export const NO_PASSPORT = new Set(["AQ", "GS", "HM", "IO", "TF", "UM"])

const DESIGNS: Record<string, PassportCoverDesign> = (() => {
  const table: Record<string, PassportCoverDesign> = { ...RESEARCHED }
  for (const code of EU_MEMBERS) table[code] = EU_BURGUNDY
  for (const code of ANDEAN_MEMBERS) table[code] = ANDEAN_BORDEAUX
  for (const [code, parent] of Object.entries(CARRIES_PASSPORT_OF)) {
    const design = table[parent]
    if (design) table[code] = design
  }
  return table
})()

/** Number of countries with a researched colour rather than the fallback. */
export const CURATED_COVER_COUNT = Object.keys(DESIGNS).length

export function passportCoverDesign(countryCode: string): PassportCoverDesign {
  return DESIGNS[countryCode.toUpperCase()] ?? DEFAULT_DESIGN
}

export function hasCuratedCover(countryCode: string): boolean {
  return countryCode.toUpperCase() in DESIGNS
}

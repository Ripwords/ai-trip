import { correctionsFor } from "./holiday-corrections"
import { addDays, publicHolidaysInYear, uncorrectedHolidaysInYear } from "./holidays"

/**
 * Well-known times of year when a country is unusually busy or quiet. A short,
 * hand-written list: only add a period whose dates and effect are common knowledge.
 * Moving dates come from the holiday data, so no year is written down here.
 */

export interface PeakPeriod {
  id: string
  name: string
  /** What a traveler may notice, in plain words. Never claims that anything is closed. */
  effect: string
  /** Moon-based: the real dates can differ by a day or so. */
  estimated: boolean
  /** First and last day, YYYY-MM-DD, both included. */
  from: string
  to: string
}

type Range = [from: string, to: string]

interface PeakRule {
  id: string
  name: string
  countries: readonly string[]
  effect: string
  estimated?: boolean
  /** Every range that starts in `year`. */
  ranges: (year: number, country: string) => Range[]
}

// ── Dates ────────────────────────────────────────────────────────────

/** The same days each year. `to` earlier than `from` runs into the next year. */
const fixed =
  (from: string, to: string) =>
  (year: number): Range[] => [[`${year}-${from}`, `${to < from ? year + 1 : year}-${to}`]]

/** First days in `year` of the holidays whose rule matches, in `country`'s data. */
function starts(country: string, year: number, rule: RegExp): string[] {
  return publicHolidaysInYear(country, null, year)
    .filter((h) => rule.test(h.rule))
    .map((h) => h.dates[0]!)
}

const around =
  (country: string, rule: RegExp, before: number, after: number) =>
  (year: number): Range[] =>
    starts(country, year, rule).map((d) => [addDays(d, -before), addDays(d, after)])

const lunarNewYear = (before: number, after: number) =>
  around("SG", /^chinese 01-0-01$/, before, after)

const RAMADAN = /^1 Ramadan/
const EID_AL_FITR = /^1 Shawwal/
const EID_AL_ADHA = /^10 Dhu al-Hijjah/

/**
 * A country's own first day of an Eid, because countries can be a day apart. Some
 * have no holiday data, so they follow the Emirates' calendar.
 */
function eidStarts(country: string, year: number, rule: RegExp): string[] {
  const own = starts(country, year, rule)
  return own.length ? own : starts("AE", year, rule)
}

const eid =
  (rule: RegExp) =>
  (year: number, country: string): Range[] =>
    eidStarts(country, year, rule).map((d) => [addDays(d, -1), addDays(d, 3)])

function ramadan(year: number, country: string): Range[] {
  const eids = [year, year + 1].flatMap((y) => eidStarts(country, y, EID_AL_FITR))
  // Not a day off in the Emirates, but the library's entry for it has the date.
  return uncorrectedHolidaysInYear("AE", null, year)
    .filter((h) => RAMADAN.test(h.rule))
    .flatMap((h): Range[] => {
      const first = h.dates[0]!
      const end = eids.find((d) => d > first)
      return end ? [[first, addDays(end, -1)]] : []
    })
}

// ── Countries ────────────────────────────────────────────────────────

const EID_COUNTRIES = "AE BD BH DZ EG ID JO KW MA MV OM PK QA SA TN TR".split(" ")
const MALAY = ["BN", "MY"]
const WESTERN_EASTER = [
  "AT",
  "BE",
  "CH",
  "CZ",
  "DE",
  "DK",
  "FI",
  "FR",
  "GB",
  "HR",
  "HU",
  "IE",
  "IS",
  "IT",
  "LU",
  "MT",
  "NL",
  "NO",
  "PL",
  "PT",
  "SE",
  "SI",
  "SK",
]

// ── Periods ──────────────────────────────────────────────────────────

const LUNAR_NEW_YEAR = { id: "lunar-new-year", name: "Lunar New Year" }
const EID_EFFECT =
  "Many people travel home, so transport and hotels may be busy. Shops, restaurants and sights may close or keep shorter hours."
const EASTER_EFFECT =
  "Transport and hotels may be busy. Shops, museums and restaurants may close or keep shorter hours, above all on the Friday, Sunday and Monday."

const PEAK_RULES: readonly PeakRule[] = [
  {
    id: "golden-week",
    name: "Golden Week",
    countries: ["JP"],
    effect:
      "Several public holidays fall in one week. Trains, hotels and popular sights are very busy, so book early.",
    ranges: fixed("04-29", "05-05"),
  },
  {
    id: "obon",
    name: "Obon",
    countries: ["JP"],
    effect:
      "Many people travel home. Trains and hotels are busy, and some small shops and restaurants may close.",
    ranges: fixed("08-13", "08-16"),
  },
  {
    id: "japan-new-year",
    name: "New Year holidays",
    countries: ["JP"],
    effect:
      "Many museums, shops and restaurants may close for a few days. Trains are busy, and so are shrines and temples from 1 January.",
    ranges: fixed("12-29", "01-03"),
  },
  {
    ...LUNAR_NEW_YEAR,
    name: "Spring Festival (Lunar New Year)",
    countries: ["CN"],
    effect:
      "One of the busiest travel times of the year. Trains, flights and hotels fill up, and many small shops and restaurants may close for several days.",
    ranges: lunarNewYear(1, 6),
  },
  {
    ...LUNAR_NEW_YEAR,
    countries: ["TW"],
    effect:
      "Trains and hotels are busy. Many shops and restaurants may close for the first days of the new year.",
    ranges: lunarNewYear(1, 4),
  },
  {
    ...LUNAR_NEW_YEAR,
    countries: ["HK", "MO", "SG", "MY"],
    effect:
      "Some shops and restaurants may close or keep shorter hours, above all on the first two days. Flights and hotels may be busy.",
    ranges: lunarNewYear(1, 2),
  },
  {
    ...LUNAR_NEW_YEAR,
    name: "Tet (Lunar New Year)",
    countries: ["VN"],
    effect:
      "Many shops, restaurants and sights may close for several days. Trains, buses and flights are very busy before and after.",
    ranges: around("VN", /^vietnamese 1-0-1$/, 1, 3),
  },
  {
    ...LUNAR_NEW_YEAR,
    name: "Seollal (Lunar New Year)",
    countries: ["KR"],
    effect:
      "Many people travel home. Trains and roads are very busy, and many shops and restaurants may close, above all on the middle day.",
    ranges: around("KR", /^1 day before korean 01-0-01/, 0, 2),
  },
  {
    id: "chuseok",
    name: "Chuseok",
    countries: ["KR"],
    effect:
      "Many people travel home. Trains and roads are very busy, and many shops and restaurants may close, above all on the middle day.",
    ranges: around("KR", /^korean 8-0-14/, 0, 2),
  },
  {
    id: "china-national-day",
    name: "National Day week",
    countries: ["CN"],
    effect:
      "One of the busiest travel weeks of the year. Trains, hotels and popular sights are very crowded, so book early.",
    ranges: fixed("10-01", "10-07"),
  },
  {
    id: "songkran",
    name: "Songkran (Thai New Year)",
    countries: ["TH"],
    effect:
      "People throw water in the streets, so expect to get wet. Buses, trains and hotels are busy, and some small businesses may close.",
    ranges: fixed("04-13", "04-15"),
  },
  {
    id: "ramadan",
    name: "Ramadan",
    countries: [...EID_COUNTRIES, ...MALAY],
    effect:
      "Many people fast in the daytime. Some restaurants may close until sunset, and sights and shops may keep shorter hours. Evenings are livelier.",
    estimated: true,
    ranges: ramadan,
  },
  {
    id: "eid-al-fitr",
    name: "Eid al-Fitr holidays",
    countries: EID_COUNTRIES,
    effect: EID_EFFECT,
    estimated: true,
    ranges: eid(EID_AL_FITR),
  },
  {
    id: "eid-al-fitr",
    name: "Hari Raya Aidilfitri holidays",
    countries: MALAY,
    effect: EID_EFFECT,
    estimated: true,
    ranges: eid(EID_AL_FITR),
  },
  {
    id: "eid-al-adha",
    name: "Eid al-Adha holidays",
    countries: EID_COUNTRIES,
    effect: EID_EFFECT,
    estimated: true,
    ranges: eid(EID_AL_ADHA),
  },
  {
    id: "christmas",
    name: "Christmas to New Year",
    countries: [...WESTERN_EASTER, "ES", "EE", "LT", "LV"],
    effect:
      "Shops, museums and restaurants may close or keep shorter hours, above all on 24 to 26 December and 1 January. Trains and flights may be busy.",
    ranges: fixed("12-24", "01-01"),
  },
  {
    id: "august-closures",
    name: "August holidays",
    countries: ["ES", "FR", "IT"],
    effect:
      "Many people are on holiday. Some small shops and restaurants in the cities may close for part of the month, and the coast is busy.",
    ranges: fixed("08-01", "08-31"),
  },
  {
    id: "easter",
    name: "Easter weekend",
    countries: [...WESTERN_EASTER, "AU", "NZ"],
    effect: EASTER_EFFECT,
    ranges: around("DE", /^easter 1$/, 3, 0),
  },
  {
    id: "easter",
    name: "Holy Week and Easter",
    countries: ["ES"],
    effect:
      "Many cities hold processions, so streets in the centre may be closed to traffic and hotels are busy. Some shops and sights may keep shorter hours.",
    ranges: around("DE", /^easter 1$/, 8, 0),
  },
  {
    id: "easter",
    name: "Orthodox Easter weekend",
    countries: ["CY", "GR"],
    effect: EASTER_EFFECT,
    ranges: around("GR", /^orthodox$/, 2, 1),
  },
  {
    id: "thanksgiving",
    name: "Thanksgiving weekend",
    countries: ["US"],
    effect:
      "Flights and roads are very busy, above all on the Wednesday and Sunday. Many shops, museums and restaurants may close on the Thursday.",
    ranges: around("US", /^4th thursday in November$/, 1, 3),
  },
  {
    id: "diwali",
    name: "Diwali",
    countries: ["IN"],
    effect:
      "Trains, flights and hotels are busy. Some shops and offices may close on the main day, and evenings are bright and loud with fireworks.",
    estimated: true,
    // India's own list leaves Diwali out. Mauritius keeps the same date.
    ranges: (year) =>
      publicHolidaysInYear("MU", null, year)
        .filter((h) => h.name === "Divali")
        .map((h) => [addDays(h.dates[0]!, -2), addDays(h.dates[0]!, 2)]),
  },
]

/** A period's ranges, with the official days off where we have them. */
function rangesIn(rule: PeakRule, country: string, year: number): Range[] {
  const official = correctionsFor(country, null, year).flatMap((c) =>
    c.period?.id === rule.id ? [c.period] : [],
  )
  return official.length
    ? official.map(({ from, to }): Range => [from, to])
    : rule.ranges(year, country)
}

/** The busy or quiet periods a day falls in, for one country. */
export function peakPeriodsOn(countryCode: string, date: string): PeakPeriod[] {
  const year = Number(date.slice(0, 4))
  if (!Number.isInteger(year)) return []
  return PEAK_RULES.filter((r) => r.countries.includes(countryCode)).flatMap((rule) => {
    // The year before too: some periods run over New Year.
    const range = [year - 1, year]
      .flatMap((y) => rangesIn(rule, countryCode, y))
      .find(([from, to]) => from <= date && date <= to)
    if (!range) return []
    const { id, name, effect, estimated = false } = rule
    return [{ id, name, effect, estimated, from: range[0], to: range[1] }]
  })
}

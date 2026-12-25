import Holidays, { type HolidaysTypes } from "date-holidays"
import { correctionsFor, FROZEN_FEASTS } from "./holiday-corrections"

/**
 * Public holidays by country and region, from the `date-holidays` data.
 * Pure: dates are plain YYYY-MM-DD and nothing here reads the clock.
 */

export interface PublicHoliday {
  name: string
  /** Set by the moon: the real day can differ by a day or so. */
  estimated: boolean
  scope: "national" | "regional"
  /** Local time, HH:MM, when only part of the day is a holiday. */
  startsAt?: string
}

export interface HolidayLookup {
  /** False when there is no data for the country. That is "unknown", never "none". */
  supported: boolean
  holidays: PublicHoliday[]
}

/** One holiday with the calendar days it covers. */
export interface DatedHoliday {
  name: string
  rule: string
  estimated: boolean
  startsAt?: string
  dates: string[]
}

const data = new Holidays()
const countries = new Set(Object.keys(data.getCountries("en")))

export function holidaysSupported(countryCode: string): boolean {
  return countries.has(countryCode)
}

/** Listed as public, but only some people get part of the day off. */
const WORKING_DAY_RULES: Record<string, ReadonlySet<string>> = {
  CN: new Set(["03-08 12:00", "05-04 12:00", "06-01", "08-01 12:00"]),
  MG: new Set(["03-08"]),
}

/**
 * Feasts whose day is set by the moon, by rule or by name. Names are needed
 * because the data also writes some of these as plain dates.
 */
const ISLAMIC_RULE = /Muharram|Safar|Rabi|Jumada|Rajab|Shaban|Ramadan|Shawwal|Dhu/i
const MOON_FEAST =
  /eid al|hari raya|laylat|mawlid|muhammad|islamic new year|arafat|hari hol of sultan iskandar|holi\b|diwali|deepavali|divali|thaipusam|nyepi|vesak|bucha|asalha|buddh|matariki|sagaalgan|tsagan|shagaa/i
/** Worked out from the calendar itself, so the day is certain. */
const COMPUTED_RULE = /^(substitutes )?(chinese|korean|vietnamese|bengali-revised) /

function isEstimated(name: string, rule: string): boolean {
  if (COMPUTED_RULE.test(rule)) return false
  return ISLAMIC_RULE.test(rule) || MOON_FEAST.test(name)
}

const EID_NAMES: Record<string, [fitr: string, adha: string]> = {
  MY: ["Hari Raya Aidilfitri", "Hari Raya Aidiladha"],
  BN: ["Hari Raya Aidilfitri", "Hari Raya Aidiladha"],
}

/** The data only has these in the local language. */
const ENGLISH_NAMES: Record<string, Record<string, string>> = {
  CH: {
    Bundesfeiertag: "Swiss National Day",
    "Fête nationale": "Swiss National Day",
    "Giorno festivo federale": "Swiss National Day",
    "Jeûne Genevois": "Geneva Fast",
  },
  ES: {
    "Fiesta Nacional de España": "National Day of Spain",
    "Día de la Constitución Española": "Constitution Day",
    "Dia de Cataluña": "National Day of Catalonia",
    "Día de Andalucía": "Andalusia Day",
    "Día de la Comunidad de Madrid": "Community of Madrid Day",
    "Día de la Comunitat Valenciana": "Valencian Community Day",
    "Día de les Illes Balears": "Balearic Islands Day",
    "San Esteban": "St Stephen’s Day",
    "San Juan": "St John’s Day",
    "Santiago Apóstol": "St James’s Day",
  },
  PT: {
    "Implantação da República": "Republic Day",
    "Restauração da Independência": "Restoration of Independence",
  },
}

function tidyName(countryCode: string, name: string): string {
  const [fitr, adha] = EID_NAMES[countryCode] ?? ["Eid al-Fitr", "Eid al-Adha"]
  const [, base = name, suffix = ""] = /^(.*?)( \(substitute day\))?$/.exec(name) ?? []
  const english = ENGLISH_NAMES[countryCode]?.[base] ?? base
  return (english + suffix)
    .replace("End of Ramadan (Eid al-Fitr)", fitr)
    .replace("Feast of the Sacrifice (Eid al-Adha)", adha)
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function toDated(countryCode: string, h: HolidaysTypes.Holiday): DatedHoliday {
  // Sri Lanka's May Day shares its row with a full moon day that moves.
  const name =
    countryCode === "LK" && h.name.startsWith("Labour Day")
      ? "Labour Day"
      : tidyName(countryCode, h.name)
  // `date` carries the local calendar day and time; `start` and `end` are UTC instants.
  const first = h.date.slice(0, 10)
  const time = h.date.slice(11, 16)
  // Rounded, because a day when the clocks change is an hour short or long.
  const days = Math.max(1, Math.round((h.end.getTime() - h.start.getTime()) / 86_400_000))
  return {
    name,
    rule: h.rule,
    estimated: isEstimated(name, h.rule),
    ...(time && time !== "00:00" ? { startsAt: time } : {}),
    dates: Array.from({ length: days }, (_, i) => addDays(first, i)),
  }
}

function calendarFor(countryCode: string, regionCode: string | null): Holidays {
  const options = { languages: ["en"] }
  return regionCode
    ? new Holidays(countryCode, regionCode, options)
    : new Holidays(countryCode, options)
}

function read(countryCode: string, calendar: Holidays, year: number): DatedHoliday[] {
  return calendar
    .getHolidays(year, "en")
    .filter((h) => h.type === "public" && !WORKING_DAY_RULES[countryCode]?.has(h.rule))
    .map((h) => toDated(countryCode, h))
}

/** What the library says, before our corrections. Only for working out moon dates. */
export function uncorrectedHolidaysInYear(
  countryCode: string,
  regionCode: string | null,
  year: number,
): DatedHoliday[] {
  if (!holidaysSupported(countryCode)) return []
  return read(countryCode, calendarFor(countryCode, regionCode), year)
}

/** Enough for every country of a few busy years. The oldest entry goes first. */
const MAX_CACHED_YEARS = 500
const yearCache = new Map<string, DatedHoliday[]>()

/** Every public holiday that starts in `year`. */
export function publicHolidaysInYear(
  countryCode: string,
  regionCode: string | null,
  year: number,
): DatedHoliday[] {
  if (!holidaysSupported(countryCode)) return []
  const key = `${countryCode}:${regionCode ?? ""}:${year}`
  const cached = yearCache.get(key)
  if (cached) return cached

  const corrections = correctionsFor(countryCode, regionCode, year)
  const removed = new Set(corrections.flatMap((c) => c.remove ?? []))
  const calendar = calendarFor(countryCode, regionCode)
  for (const [rule, name] of corrections.flatMap((c) => c.add ?? [])) {
    calendar.setHoliday(rule, { name: { en: name }, type: "public" })
  }
  const holidays = read(countryCode, calendar, year)
    .filter((h) => !removed.has(h.rule) && !FROZEN_FEASTS[countryCode]?.has(h.rule))
    .map((h) => {
      const days = corrections.find((c) => c.shift?.rules.includes(h.rule))?.shift?.days
      return days ? { ...h, dates: h.dates.map((d) => addDays(d, days)) } : h
    })
  if (yearCache.size >= MAX_CACHED_YEARS) yearCache.delete([...yearCache.keys()][0]!)
  yearCache.set(key, holidays)
  return holidays
}

function on(countryCode: string, regionCode: string | null, date: string): DatedHoliday[] {
  const year = Number(date.slice(0, 4))
  // The year before too: a holiday of several days can run over New Year.
  const holidays = [year - 1, year].flatMap((y) =>
    publicHolidaysInYear(countryCode, regionCode, y).filter((h) => h.dates.includes(date)),
  )
  // Vietnam lists New Year's Day on its own and again inside the five days off.
  const tet = countryCode === "VN" && holidays.some((h) => h.name.endsWith("New Year Holidays"))
  return holidays.filter(
    (h, i) =>
      holidays.findIndex((o) => o.name === h.name) === i &&
      !(tet && h.name === "Vietnamese New Year"),
  )
}

export function publicHolidaysOn(
  countryCode: string,
  regionCode: string | null,
  date: string,
): HolidayLookup {
  if (!holidaysSupported(countryCode)) return { supported: false, holidays: [] }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { supported: true, holidays: [] }

  const national = on(countryCode, null, date)
  const region = regionCode && regionCode in states(countryCode) ? regionCode : null
  // By rule: a region may have its own name for a holiday the whole country has.
  const nationalRules = new Set(national.map((h) => h.rule))
  const holidays = (region ? on(countryCode, region, date) : national).map(
    ({ name, estimated, rule, startsAt }): PublicHoliday => ({
      name,
      estimated,
      scope: nationalRules.has(rule) ? "national" : "regional",
      ...(startsAt ? { startsAt } : {}),
    }),
  )
  return { supported: true, holidays }
}

// ── Regions ──────────────────────────────────────────────────────────

function states(countryCode: string): Record<string, string> {
  return data.getStates(countryCode, "en") ?? {}
}

/** Google adds a state's title in Malaysia: "Johor Darul Ta'zim" is Johor. */
export function plainRegionName(name: string): string {
  return name.replace(/ (Darul|Indera) .*$/i, "")
}

/** "Canton of Zürich" and "Zurich" both become "zurich". */
function normalizeRegion(name: string): string {
  return plainRegionName(name)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(
      /\b(canton|state|federal|territory|wilayah|persekutuan|province|region|community|comunidad|principality|hansestadt|of|the|de)\b/g,
      " ",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

/** Google's English names, where the holiday data spells the region another way. */
const REGION_ALIASES: Record<string, Record<string, string>> = {
  AT: { wien: "9" },
  BE: { brussels: "BRU", flanders: "VLG", wallonia: "WAL" },
  BR: { district: "DF" },
  DE: {
    bavaria: "BY",
    hesse: "HE",
    "lower saxony": "NI",
    "north rhine westphalia": "NW",
    "rhineland palatinate": "RP",
    saxony: "SN",
    "saxony anhalt": "ST",
    thuringia: "TH",
  },
  ES: { andalusia: "AN", navarre: "NC", "chartered navarre": "NC", ceuta: "CE", melilla: "ML" },
  MY: { melaka: "04", "pulau pinang": "07" },
  NZ: { "manawatu whanganui": "MWT", "west coast": "WTC" },
}

/** The holiday data's code for Google's administrative_area_level_1, if it has one. */
export function matchRegion(
  countryCode: string,
  region: { long: string; short: string } | null,
): string | null {
  if (!region || !holidaysSupported(countryCode)) return null
  const byName = new Map(
    Object.entries(states(countryCode)).map(([code, name]) => [normalizeRegion(name), code]),
  )
  for (const name of [region.long, region.short].map(normalizeRegion)) {
    const code = byName.get(name) ?? REGION_ALIASES[countryCode]?.[name]
    if (code) return code
  }
  return region.short in states(countryCode) ? region.short : null
}

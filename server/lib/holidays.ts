import Holidays, { type HolidaysTypes } from "date-holidays"

/**
 * Public holidays by country and region, from the `date-holidays` data.
 * Pure: dates are plain YYYY-MM-DD and nothing here reads the clock.
 */

export interface PublicHoliday {
  name: string
  /** Set by the moon or announced late: the real day can differ by a day or so. */
  estimated: boolean
  scope: "national" | "regional"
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

const ISLAMIC_RULE = /Muharram|Safar|Rabi|Jumada|Rajab|Shaban|Ramadan|Shawwal|Dhu/i
const MOVING_FEAST =
  /poya|id-ul|milad|shiva|deepavali|divali|diwali|vesak|nyepi|holi phagwa|chaturthi|buddha|janmashtami|durga puja|guru gobind|maharana pratap|valmiki|basava|kanakadasa/i

/** The data lists these under one fixed date, which was only right for one year. */
function isFrozenFeast(h: HolidaysTypes.Holiday): boolean {
  return /^\d\d-\d\d$/.test(h.rule) && MOVING_FEAST.test(h.name)
}

function isEstimated(h: HolidaysTypes.Holiday): boolean {
  if (ISLAMIC_RULE.test(h.rule)) return true
  return MOVING_FEAST.test(h.name) && !/^(chinese|korean) /.test(h.rule)
}

const EID_NAMES: Record<string, [fitr: string, adha: string]> = {
  MY: ["Hari Raya Aidilfitri", "Hari Raya Aidiladha"],
  BN: ["Hari Raya Aidilfitri", "Hari Raya Aidiladha"],
}

function tidyName(countryCode: string, name: string): string {
  const [fitr, adha] = EID_NAMES[countryCode] ?? ["Eid al-Fitr", "Eid al-Adha"]
  return name
    .replace("End of Ramadan (Eid al-Fitr)", fitr)
    .replace("Feast of the Sacrifice (Eid al-Adha)", adha)
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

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

  const options = { languages: ["en"] }
  const calendar = regionCode
    ? new Holidays(countryCode, regionCode, options)
    : new Holidays(countryCode, options)
  const holidays = calendar.getHolidays(year, "en").flatMap((h): DatedHoliday[] => {
    if (h.type !== "public" || WORKING_DAY_RULES[countryCode]?.has(h.rule)) return []
    // Sri Lanka's May Day shares its row with a full moon day that moves.
    const labourDay = countryCode === "LK" && h.name.startsWith("Labour Day")
    if (!labourDay && isFrozenFeast(h)) return []
    // `date` carries the local calendar day; `start` and `end` are UTC instants.
    const first = h.date.slice(0, 10)
    const days = Math.max(1, Math.floor((h.end.getTime() - h.start.getTime()) / 86_400_000))
    return [
      {
        name: labourDay ? "Labour Day" : tidyName(countryCode, h.name),
        rule: h.rule,
        estimated: !labourDay && isEstimated(h),
        dates: Array.from({ length: days }, (_, i) => addDays(first, i)),
      },
    ]
  })
  yearCache.set(key, holidays)
  return holidays
}

function on(countryCode: string, regionCode: string | null, date: string): DatedHoliday[] {
  const year = Number(date.slice(0, 4))
  // The year before too: a holiday of several days can run over New Year.
  return [year - 1, year].flatMap((y) =>
    publicHolidaysInYear(countryCode, regionCode, y).filter((h) => h.dates.includes(date)),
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
  const nationalNames = new Set(national.map((h) => h.name))
  const local = region ? on(countryCode, region, date) : national
  const holidays = local
    // Vietnam lists "Vietnamese New Year" inside "Vietnamese New Year Holidays".
    .filter(
      ({ name }, i) => !local.some((o, j) => o.name.includes(name) && (o.name !== name || j < i)),
    )
    .map(({ name, estimated }): PublicHoliday => {
      return { name, estimated, scope: nationalNames.has(name) ? "national" : "regional" }
    })
  return { supported: true, holidays }
}

// ── Regions ──────────────────────────────────────────────────────────

function states(countryCode: string): Record<string, string> {
  return data.getStates(countryCode, "en") ?? {}
}

/** "Canton of Zürich" and "Zurich" both become "zurich". */
function normalizeRegion(name: string): string {
  return name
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

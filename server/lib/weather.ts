import { z } from "zod"
import type { DayWeather } from "#shared/utils/weather"
import { addCalendarDays } from "./stays"

const coordinate = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .pipe(z.coerce.number().min(-limit).max(limit))
    .transform((value) => Number(value.toFixed(2)))
export const weatherQuery = z.object({
  lat: coordinate(90),
  lng: coordinate(180),
  /** The trip on screen. A guest is only known by the trip they joined. */
  tripId: z.string().uuid().optional(),
  dates: z
    .string()
    .max(366 * 11)
    .transform((value) => value.split(","))
    .pipe(
      z
        .array(z.iso.date().refine((date) => date >= "1940-01-01" && date <= "2100-12-31"))
        .min(1)
        .max(366),
    )
    .refine(
      (dates) =>
        dates.every((date, i) => !i || date > dates[i - 1]!) &&
        Date.parse(dates.at(-1)!) - Date.parse(dates[0]!) <= 365 * 86400000,
    ),
})

export interface Daily {
  time: string[]
  temperature_2m_max: (number | null)[]
  temperature_2m_min: (number | null)[]
  weather_code?: (number | null)[]
  precipitation_probability_max?: (number | null)[]
  precipitation_sum?: (number | null)[]
}

export function destinationDate(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(now)
}

export function selectDates(dates: string[], today: string) {
  const last = addCalendarDays(today, 6)
  const groups: Record<DayWeather["kind"], string[]> = { actual: [], forecast: [], typical: [] }
  for (const date of dates) {
    const kind = date < today ? "actual" : date <= last ? "forecast" : "typical"
    groups[kind].push(date)
  }
  return groups
}

export function archiveYears(today: string) {
  // Leave a week for December's last readings to reach the archive.
  const last = Number(addCalendarDays(today, -7).slice(0, 4)) - 1
  return { start: `${last - 4}-01-01`, end: `${last}-12-31` }
}

export function dailyWeather(
  kind: "forecast" | "actual",
  data: Daily,
  dates: string[],
): DayWeather[] {
  const result: DayWeather[] = []
  for (const [i, date] of data.time.entries()) {
    if (!dates.includes(date)) continue
    const low = data.temperature_2m_min[i]
    const high = data.temperature_2m_max[i]
    if (low == null || high == null) continue
    const day = {
      date,
      tempMin: Math.round(low),
      tempMax: Math.round(high),
      weatherCode: data.weather_code?.[i] ?? null,
    }
    result.push(
      kind === "forecast"
        ? { ...day, kind, rainChance: data.precipitation_probability_max?.[i] ?? null }
        : { ...day, kind },
    )
  }
  return result
}

function sampleWindow(year: string, monthDay: string) {
  const center = year + monthDay
  // In ordinary years Feb 29 sits between Feb 28 and Mar 1. Take three days on each side.
  const missingLeapDay = monthDay === "-02-29" && addCalendarDays(center, 0) !== center
  const window = new Set<string>()
  for (let i = -3; i <= (missingLeapDay ? 2 : 3); i++) {
    window.add(addCalendarDays(center, i).slice(5))
  }
  return window
}

export type ArchiveRange = ReturnType<typeof archiveYears>

export function typicalRanges(dates: string[], years: ArchiveRange) {
  const samples = new Set<string>()
  for (let year = Number(years.start.slice(0, 4)); year <= Number(years.end.slice(0, 4)); year++) {
    for (const date of dates) {
      for (const day of sampleWindow(String(year), date.slice(4))) samples.add(`${year}-${day}`)
    }
  }
  const sorted = [...samples].toSorted()
  const daysBetween = (start: string, end: string) =>
    (Date.parse(end) - Date.parse(start)) / 86400000
  function merge(maxGap: number) {
    const ranges: ArchiveRange[] = []
    for (const date of sorted) {
      const last = ranges.at(-1)
      if (last && daysBetween(last.end, date) <= maxGap) last.end = date
      else ranges.push({ start: date, end: date })
    }
    return ranges
  }

  const windows = merge(1)
  // Open-Meteo charges at least one unit per range (14 days × 10 variables, here 3).
  // For scattered returns, bridge short gaps if the URL or cost would be excessive.
  const cost = ({ start, end }: ArchiveRange) =>
    Math.max(1, ((daysBetween(start, end) + 1) * 3) / 140)
  const total = windows.reduce((sum, window) => sum + cost(window), 0)
  return windows.length > 30 || total > cost(years) ? merge(60) : windows
}

export function typicalSummaries(
  dates: string[],
  response: { daily: Daily } | { daily: Daily }[],
): DayWeather[] {
  const ranges = Array.isArray(response) ? response : [response]
  const daily: Daily = {
    time: ranges.flatMap((r) => r.daily.time),
    temperature_2m_max: ranges.flatMap((r) => r.daily.temperature_2m_max),
    temperature_2m_min: ranges.flatMap((r) => r.daily.temperature_2m_min),
    precipitation_sum: ranges.flatMap(
      (r) => r.daily.precipitation_sum ?? r.daily.time.map(() => null),
    ),
  }
  return dates.flatMap((date) => typicalWeather(date, daily) ?? [])
}

export function typicalWeather(date: string, data: Daily): DayWeather | undefined {
  let count = 0
  let wet = 0
  let totalHigh = 0
  let totalLow = 0
  const years = new Set<string>()
  let year = ""
  let window = new Set<string>()
  for (const [i, sample] of data.time.entries()) {
    if (year !== sample.slice(0, 4)) {
      year = sample.slice(0, 4)
      window = sampleWindow(year, date.slice(4))
    }
    if (!window.has(sample.slice(5))) continue
    const high = data.temperature_2m_max[i]
    const low = data.temperature_2m_min[i]
    const precipitation = data.precipitation_sum?.[i]
    if (high == null || low == null || precipitation == null) continue
    count++
    years.add(year)
    totalHigh += high
    totalLow += low
    if (precipitation >= 1) wet++
  }
  if (years.size < 3) return
  return {
    kind: "typical",
    date,
    tempMax: Math.round(totalHigh / count),
    tempMin: Math.round(totalLow / count),
    wetFraction: wet / count,
  }
}

interface WeatherSources {
  forecast: () => Promise<{ timezone: string; daily: Daily }>
  actual: (start: string, end: string, finished: boolean) => Promise<Daily>
  typical: (dates: string[], years: ArchiveRange) => Promise<DayWeather[]>
}

export async function locationWeather(
  dates: string[],
  now: Date,
  sources: WeatherSources,
): Promise<DayWeather[]> {
  // Only dates near the forecast window need a timezone lookup. The forecast includes it.
  const utc = now.toISOString().slice(0, 10)
  const earliest = addCalendarDays(utc, -1)
  const latest = addCalendarDays(utc, 7)
  const near = dates.some((date) => date >= earliest && date <= latest)
  const forecast = near ? await sources.forecast().catch(() => null) : null
  const today = forecast ? destinationDate(now, forecast.timezone) : utc
  const safeDates = forecast ? dates : dates.filter((date) => date < earliest || date > latest)
  const groups = selectDates(safeDates, today)
  const lastActual = groups.actual.at(-1)
  const [actual, typical] = await Promise.all([
    lastActual
      ? sources
          .actual(groups.actual[0]!, lastActual, lastActual < addCalendarDays(today, -7))
          .catch(() => null)
      : null,
    groups.typical.length
      ? sources.typical(groups.typical, archiveYears(today)).catch(() => null)
      : null,
  ])
  const result = actual ? dailyWeather("actual", actual, groups.actual) : []
  if (forecast) result.push(...dailyWeather("forecast", forecast.daily, groups.forecast))
  if (typical) result.push(...typical)
  return result
}

import type { DayWeather } from "#shared/utils/weather"
import { haversineKm } from "#shared/utils/passport-history"
import { getWeatherInfo } from "./weatherCodes"

export const MAX_WEATHER_AREAS = 12
const GROUP_RADIUS_KM = 15

interface Point {
  lat: number
  lng: number
}

interface WeatherDay {
  date: string
  dayNumber: number
  activities: { lat: number | null; lng: number | null }[]
  accommodationName: string | null
  accommodationLat: number | null
  accommodationLng: number | null
}

export function weatherLocations(sortedDays: WeatherDay[]) {
  let stay: Point | null = null
  const known = sortedDays.flatMap((day) => {
    if (day.accommodationLat != null && day.accommodationLng != null) {
      stay = { lat: day.accommodationLat, lng: day.accommodationLng }
    } else if (day.accommodationName) stay = null
    const stop = day.activities.find((a): a is Point => a.lat != null && a.lng != null)
    const point = stop ?? stay
    return point ? [{ dayNumber: day.dayNumber, point }] : []
  })
  if (!known.length) return { requests: [], capped: false }
  let capped = false
  let nearest = 0
  const groups: (Point & { dates: string[] })[] = []
  for (const day of sortedDays) {
    const gap = (index: number) => Math.abs(known[index]!.dayNumber - day.dayNumber)
    while (nearest + 1 < known.length && gap(nearest + 1) < gap(nearest)) nearest++
    const location = known[nearest]!.point
    const group = groups.find((item) => haversineKm(item, location) <= GROUP_RADIUS_KM)
    if (group) group.dates.push(day.date)
    else if (groups.length < MAX_WEATHER_AREAS) {
      groups.push({ lat: location.lat, lng: location.lng, dates: [day.date] })
    } else capped = true
  }
  const requests = []
  for (const { lat, lng, dates } of groups) {
    let chunk: string[] = []
    for (const date of dates) {
      if (!chunk.length || Date.parse(date) - Date.parse(chunk[0]!) > 365 * 86400000) {
        chunk = []
        requests.push({ lat, lng, dates: chunk })
      }
      chunk.push(date)
    }
  }
  return { requests, capped }
}

function frequency(fraction: number, cold: boolean) {
  const wet = cold ? "rain or snow" : "rain"
  if (fraction < 0.1) return cold ? "rarely rains or snows" : "rarely rains"
  if (fraction >= 0.9) return `${wet} almost every day`
  // Prefer the simplest fraction within three percentage points of the sample.
  for (let days = 2; days <= 10; days++) {
    const count = Math.round(fraction * days)
    if (Math.abs(count / days - fraction) <= 0.03 || days === 10)
      return `${wet} about ${count} ${count === 1 ? "day" : "days"} in ${days}`
  }
}

export function weatherText(weather: DayWeather) {
  const { tempMin, tempMax } = weather
  const range =
    tempMin === tempMax ? `${tempMin}°C` : `${tempMin}${tempMin < 0 ? " to " : "–"}${tempMax}°C`
  const cold = tempMin <= 2
  if (weather.kind === "typical") return `Usually ${range}, ${frequency(weather.wetFraction, cold)}`
  const label = weather.weatherCode == null ? null : getWeatherInfo(weather.weatherCode).label
  const conditions = label && label !== "Unknown" ? `, ${label.toLowerCase()}` : ""
  if (weather.kind === "actual") return `It was ${range}${conditions}`
  const chance = weather.rainChance
  const wet = (weather.weatherCode ?? 0) >= 51
  const rain =
    chance == null || (wet && chance < 30)
      ? ""
      : `, ${chance}% chance of ${cold ? "rain or snow" : "rain"}`
  return `Forecast ${range}${conditions}${rain}`
}

import type { DayWeather } from "#shared/utils/weather"
import { haversineKm } from "#shared/utils/passport-history"
import { getWeatherInfo } from "./weatherCodes"

const MAX_LOCATIONS = 6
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
  if (!known.length) return []
  let nearest = 0
  const groups: (Point & { dates: string[] })[] = []
  for (const day of sortedDays) {
    const gap = (index: number) => Math.abs(known[index]!.dayNumber - day.dayNumber)
    while (nearest + 1 < known.length && gap(nearest + 1) < gap(nearest)) nearest++
    const location = known[nearest]!.point
    const group = groups.find((item) => haversineKm(item, location) <= GROUP_RADIUS_KM)
    if (group) group.dates.push(day.date)
    else if (groups.length < MAX_LOCATIONS) {
      groups.push({ lat: location.lat, lng: location.lng, dates: [day.date] })
    }
  }
  return groups
}

export function weatherText(weather: DayWeather) {
  const range = `${weather.tempMin}–${weather.tempMax}°`
  if (weather.kind === "typical")
    return `Usually ${range}, rain on ${Math.round(weather.wetFraction * 100)}% of days`
  const label = weather.weatherCode == null ? null : getWeatherInfo(weather.weatherCode).label
  const conditions = label && label !== "Unknown" ? `, ${label.toLowerCase()}` : ""
  if (weather.kind === "actual") return `It was ${range}${conditions}`
  const rain = weather.rainChance == null ? "" : `, ${weather.rainChance}% chance of rain`
  return `Forecast ${range}${conditions}${rain}`
}

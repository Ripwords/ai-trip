import {
  type ArchiveRange,
  typicalRanges,
  typicalSummaries,
  destinationDate,
  locationWeather,
  weatherQuery,
  type Daily,
} from "../lib/weather"

const temperatures = "temperature_2m_max,temperature_2m_min"
const forecast = defineCachedFunction(
  (lat: number, lng: number) =>
    $fetch<{ timezone: string; daily: Daily }>("https://api.open-meteo.com/v1/forecast", {
      params: {
        latitude: lat,
        longitude: lng,
        timezone: "auto",
        forecast_days: 7,
        daily: `${temperatures},weather_code,precipitation_probability_max`,
      },
      retry: 0,
      timeout: 8000,
    }),
  {
    name: "weatherForecast",
    maxAge: 6 * 3600,
    swr: false,
    validate: ({ value }) =>
      !!value && value.daily.time[0] === destinationDate(new Date(), value.timezone),
  },
)

const archiveUrl = "https://archive-api.open-meteo.com/v1/archive"
const month = 30 * 86400

function pastWeather(maxAge: number) {
  return defineCachedFunction(
    async (lat: number, lng: number, start: string, end: string) => {
      const { daily } = await $fetch<{ daily: Daily }>(archiveUrl, {
        params: {
          latitude: lat,
          longitude: lng,
          timezone: "auto",
          start_date: start,
          end_date: end,
          daily: `${temperatures},weather_code`,
        },
        retry: 0,
        timeout: 10000,
      })
      return daily
    },
    {
      name: `weather-actual-${maxAge}`,
      maxAge,
      swr: false,
      validate: ({ value }) =>
        !!value?.temperature_2m_max.some(
          (high, i) => high != null && value.temperature_2m_min[i] != null,
        ),
    },
  )
}

const recent = pastWeather(6 * 3600)
const finished = pastWeather(month)
const typical = defineCachedFunction(
  async (lat: number, lng: number, dates: string[], years: ArchiveRange) => {
    const ranges = typicalRanges(dates, years)
    const response = await $fetch<{ daily: Daily } | { daily: Daily }[]>(archiveUrl, {
      params: {
        latitude: ranges.map(() => lat).join(","),
        longitude: ranges.map(() => lng).join(","),
        timezone: "auto",
        start_date: ranges.map((r) => r.start).join(","),
        end_date: ranges.map((r) => r.end).join(","),
        daily: `${temperatures},precipitation_sum`,
      },
      retry: 0,
      timeout: 10000,
    })
    return typicalSummaries(dates, response)
  },
  { name: "weather-typical", maxAge: month, swr: false, validate: ({ value }) => !!value?.length },
)

export default defineEventHandler(async (event) => {
  const { lat, lng, dates, tripId } = await getValidatedQuery(event, weatherQuery.parse)
  await requireTripVisitor(event, "view", tripId)
  return locationWeather(dates, new Date(), {
    forecast: () => forecast(lat, lng),
    actual: (start, end, old) => (old ? finished : recent)(lat, lng, start, end),
    typical: (dates, years) => typical(lat, lng, dates, years),
  })
})

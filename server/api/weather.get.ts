import { destinationDate, locationWeather, weatherQuery, type Daily } from "../lib/weather"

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

function archive(kind: "actual" | "typical", maxAge: number) {
  return defineCachedFunction(
    async (lat: number, lng: number, start: string, end: string) => {
      const { daily } = await $fetch<{ daily: Daily }>(
        "https://archive-api.open-meteo.com/v1/archive",
        {
          params: {
            latitude: lat,
            longitude: lng,
            timezone: "auto",
            start_date: start,
            end_date: end,
            daily: `${temperatures},${kind === "actual" ? "weather_code" : "precipitation_sum"}`,
          },
          retry: 0,
          timeout: 10000,
        },
      )
      return daily
    },
    { name: `weather-${kind}`, maxAge, swr: false },
  )
}

const actual = archive("actual", 6 * 3600)
const typical = archive("typical", 30 * 86400)

export default defineEventHandler(async (event) => {
  await requireAuth(event)
  const { lat, lng, dates } = await getValidatedQuery(event, weatherQuery.parse)
  return locationWeather(dates, new Date(), {
    forecast: () => forecast(lat, lng),
    actual: (start, end) => actual(lat, lng, start, end),
    typical: (start, end) => typical(lat, lng, start, end),
  })
})

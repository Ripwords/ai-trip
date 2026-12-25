import assert from "node:assert/strict"
import { it } from "node:test"
import { weatherLocations, weatherText } from "./trip-weather"

const sydney = { lat: -33.87, lng: 151.21 }
const melbourne = { lat: -37.81, lng: 144.96 }
function day(n: number, stop?: typeof sydney, stay?: typeof sydney) {
  return {
    date: new Date(Date.UTC(2027, 0, n)).toISOString().slice(0, 10),
    dayNumber: n,
    activities: stop ? [stop] : [],
    accommodationName: stay ? "Hotel" : null,
    accommodationLat: stay?.lat ?? null,
    accommodationLng: stay?.lng ?? null,
  }
}

it("uses each day's mapped stop first, carries the stay and groups nearby days including returns", () => {
  assert.deepEqual(
    weatherLocations([
      day(1, melbourne, sydney),
      day(2),
      day(3, { ...sydney, lat: -33.88 }),
      day(4, melbourne),
      day(5),
    ]).requests,
    [
      { ...melbourne, dates: ["2027-01-01", "2027-01-04"] },
      { ...sydney, dates: ["2027-01-02", "2027-01-03", "2027-01-05"] },
    ],
  )
})

it("fills gaps from the closest located day in either direction and skips an unmapped trip", () => {
  assert.deepEqual(
    weatherLocations([day(1), day(2, sydney), day(3), day(4), day(5, melbourne), day(6)]).requests,
    [
      { ...sydney, dates: ["2027-01-01", "2027-01-02", "2027-01-03"] },
      { ...melbourne, dates: ["2027-01-04", "2027-01-05", "2027-01-06"] },
    ],
  )
  assert.deepEqual(weatherLocations([day(1)]), { requests: [], capped: false })
})

it("reports skipped areas only when a day exceeds the cap, keeping later returns", () => {
  const days = Array.from({ length: 12 }, (_, i) => day(i + 1, { lat: i, lng: 0 }))
  assert.equal(weatherLocations(days).capped, false)
  const { requests, capped } = weatherLocations([
    ...days,
    day(13, sydney),
    day(14, { lat: 0, lng: 0 }),
  ])
  assert.equal(capped, true)
  assert.equal(requests.length, 12)
  assert.deepEqual(requests[0]?.dates, ["2027-01-01", "2027-01-14"])
  assert.equal(requests.flatMap((group) => group.dates).length, 13)
})

it("splits by date span even for sparse returns, without counting chunks as areas", () => {
  const days = Array.from({ length: 367 }, (_, i) => day(i + 1, sydney))
  const { requests, capped } = weatherLocations(days)
  assert.equal(capped, false)
  assert.deepEqual(
    requests.map((r) => r.dates.length),
    [366, 1],
  )
  assert.deepEqual(
    requests.flatMap((r) => r.dates),
    days.map((d) => d.date),
  )
  assert.equal(weatherLocations([days[0]!, days[366]!]).requests.length, 2)
})

it("labels every day in words and separates rain frequency from forecast probability", () => {
  const temps = { date: "2027-01-01", tempMin: 18, tempMax: 24 }
  assert.equal(
    weatherText({ ...temps, kind: "typical", wetFraction: 1 / 3 }),
    "Usually 18–24°C, rain about 1 day in 3",
  )
  assert.equal(
    weatherText({ ...temps, kind: "actual", weatherCode: 3 }),
    "It was 18–24°C, overcast",
  )
  assert.equal(
    weatherText({ ...temps, kind: "forecast", weatherCode: null, rainChance: 0 }),
    "Forecast 18–24°C, 0% chance of rain",
  )
  assert.equal(
    weatherText({ ...temps, kind: "forecast", weatherCode: null, rainChance: null }),
    "Forecast 18–24°C",
  )
})

it("uses plain frequencies, Celsius and cold-weather wording", () => {
  const cold = { date: "2027-01-01", tempMin: -12, tempMax: -5 }
  const typical = (wetFraction: number) => weatherText({ ...cold, kind: "typical", wetFraction })
  assert.equal(typical(0.34), "Usually -12 to -5°C, rain or snow about 1 day in 3")
  assert.equal(typical(0.4), "Usually -12 to -5°C, rain or snow about 2 days in 5")
  assert.equal(typical(0.67), "Usually -12 to -5°C, rain or snow about 2 days in 3")
  assert.equal(typical(0.97), "Usually -12 to -5°C, rain or snow almost every day")
  assert.equal(typical(0), "Usually -12 to -5°C, rarely rains or snows")
  assert.equal(
    weatherText({ ...cold, tempMin: 7, tempMax: 7, kind: "typical", wetFraction: 0.04 }),
    "Usually 7°C, rarely rains",
  )
})

it("keeps low chances for dry forecasts and avoids contradicting wet conditions", () => {
  const forecast = { date: "2027-01-01", tempMin: 2, tempMax: 6, kind: "forecast" as const }
  assert.equal(
    weatherText({ ...forecast, weatherCode: 85, rainChance: 70 }),
    "Forecast 2–6°C, light snow showers, 70% chance of rain or snow",
  )
  assert.equal(
    weatherText({ ...forecast, weatherCode: 80, rainChance: 0 }),
    "Forecast 2–6°C, rain showers",
  )
  assert.equal(
    weatherText({ ...forecast, weatherCode: 51, rainChance: 29 }),
    "Forecast 2–6°C, light drizzle",
  )
  assert.match(
    weatherText({ ...forecast, weatherCode: 51, rainChance: 30 }),
    /30% chance of rain or snow/,
  )
  assert.match(
    weatherText({ ...forecast, weatherCode: 3, rainChance: 5 }),
    /5% chance of rain or snow/,
  )
})

it("names freezing precipitation, snow grains and snow showers", () => {
  const actual = { date: "2027-01-01", tempMin: -3, tempMax: -3, kind: "actual" as const }
  assert.deepEqual(
    [56, 57, 66, 67, 77, 85, 86].map((weatherCode) => weatherText({ ...actual, weatherCode })),
    [
      "It was -3°C, light freezing drizzle",
      "It was -3°C, dense freezing drizzle",
      "It was -3°C, light freezing rain",
      "It was -3°C, heavy freezing rain",
      "It was -3°C, snow grains",
      "It was -3°C, light snow showers",
      "It was -3°C, heavy snow showers",
    ],
  )
})

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  archiveYears,
  locationWeather,
  dailyWeather,
  destinationDate,
  selectDates,
  typicalWeather,
  typicalRanges,
  typicalSummaries,
  weatherQuery,
  type Daily,
} from "./weather"

describe("local weather dates", () => {
  it("uses the destination day on both sides of UTC midnight and stops at day seven", () => {
    const now = new Date("2026-12-31T13:15:00Z")
    const today = destinationDate(now, "Australia/Sydney")
    assert.equal(today, "2027-01-01")
    assert.equal(destinationDate(now, "America/Los_Angeles"), "2026-12-31")
    assert.equal(
      destinationDate(new Date("2027-01-01T01:00Z"), "America/Los_Angeles"),
      "2026-12-31",
    )
    assert.deepEqual(selectDates(["2026-12-31", "2027-01-01", "2027-01-07", "2027-01-08"], today), {
      actual: ["2026-12-31"],
      forecast: ["2027-01-01", "2027-01-07"],
      typical: ["2027-01-08"],
    })
  })

  it("counts through leap day and New Year", () => {
    assert.deepEqual(selectDates(["2028-03-01", "2028-03-02"], "2028-02-24").forecast, [
      "2028-03-01",
    ])
    assert.deepEqual(selectDates(["2027-01-01", "2027-01-02"], "2026-12-26").typical, [
      "2027-01-02",
    ])
  })

  it("waits for a complete archive year even for a trip years away", () => {
    assert.deepEqual(archiveYears("2027-01-03"), { start: "2021-01-01", end: "2025-12-31" })
    assert.deepEqual(archiveYears("2027-01-10"), { start: "2022-01-01", end: "2026-12-31" })
    assert.deepEqual(selectDates(["2031-05-01"], "2027-01-03").typical, ["2031-05-01"])
  })
})

const days: Daily = {
  time: ["2021-12-31", "2022-01-01", "2023-01-04", "2024-01-05", "2025-01-02"],
  temperature_2m_max: [22, 24, 26, 50, null],
  temperature_2m_min: [16, 18, 20, 40, null],
  precipitation_sum: [0.99, 1, 0, 8, null],
}

describe("weather summaries", () => {
  it("wraps the three-day window at New Year, counts 1 mm and ignores missing readings", () => {
    assert.deepEqual(typicalWeather("2030-01-01", days), {
      kind: "typical",
      date: "2030-01-01",
      tempMin: 18,
      tempMax: 24,
      wetFraction: 1 / 3,
    })
    assert.equal(typicalWeather("2030-06-01", days), undefined)
    assert.equal(
      typicalWeather("2030-01-01", { ...days, precipitation_sum: [null, null, 0, 8, null] }),
      undefined,
    )
  })

  it("samples both sides of Feb 29 even in non-leap years", () => {
    assert.deepEqual(
      typicalWeather("2032-02-29", {
        ...days,
        time: ["2021-02-26", "2022-03-03", "2024-02-29", "2025-03-04", "2025-02-25"],
      }),
      { kind: "typical", date: "2032-02-29", tempMin: 18, tempMax: 24, wetFraction: 1 / 3 },
    )
  })

  it("keeps actual dates, omits unreported days and distinguishes 0% from unknown", () => {
    const data = {
      ...days,
      weather_code: [3, 0, null, 1, null],
      precipitation_probability_max: [0, 85, null, null, null],
    }
    assert.deepEqual(dailyWeather("actual", data, ["2021-12-31", "2025-01-02"]), [
      { kind: "actual", date: "2021-12-31", tempMin: 16, tempMax: 22, weatherCode: 3 },
    ])
    assert.deepEqual(dailyWeather("forecast", data, ["2021-12-31", "2022-01-01", "2023-01-04"]), [
      {
        kind: "forecast",
        date: "2021-12-31",
        tempMin: 16,
        tempMax: 22,
        weatherCode: 3,
        rainChance: 0,
      },
      {
        kind: "forecast",
        date: "2022-01-01",
        tempMin: 18,
        tempMax: 24,
        weatherCode: 0,
        rainChance: 85,
      },
      {
        kind: "forecast",
        date: "2023-01-04",
        tempMin: 20,
        tempMax: 26,
        weatherCode: null,
        rainChance: null,
      },
    ])
  })
})

it("bounds each single-location request and requires real, ordered dates", () => {
  const query = { lat: "-33.86", lng: "151.2", dates: "2028-02-29,2028-03-01" }
  assert.equal(weatherQuery.safeParse(query).success, true)
  const rounded = weatherQuery.parse({ ...query, lat: "-33.857", lng: "151.2137" })
  assert.equal(rounded.lat, -33.86)
  assert.equal(rounded.lng, 151.21)
  for (const invalid of [
    { lat: "-90.001" },
    { lat: "-91" },
    { lng: "181" },
    { lat: "" },
    { lng: ["0", "1"] },
    { dates: "2027-02-29" },
    { dates: "" },
    { dates: "2027-02-01,2027-01-01" },
    { dates: "2020-01-01,2026-01-01" },
    { dates: Array(367).fill("2026-01-01").join(",") },
  ]) {
    assert.equal(weatherQuery.safeParse({ ...query, ...invalid }).success, false)
  }
})

describe("a location request", () => {
  const now = new Date("2026-12-25T13:15Z")
  it("combines all three sources and requests only past dates from the archive", async () => {
    const requests: string[] = []
    const result = await locationWeather(
      ["2026-12-19", "2026-12-25", "2026-12-26", "2027-01-01", "2027-01-02"],
      now,
      {
        forecast: async () => ({
          timezone: "Australia/Sydney",
          daily: { ...days, time: ["2026-12-26", "2027-01-01"] },
        }),
        actual: async (start, end) => {
          requests.push(start, end)
          return { ...days, time: [start, end] }
        },
        typical: async (dates, years) => {
          requests.push(...dates, years.start, years.end)
          return typicalSummaries(dates, [{ daily: days }])
        },
      },
    )
    assert.deepEqual(requests, [
      "2026-12-19",
      "2026-12-25",
      "2027-01-02",
      "2021-01-01",
      "2025-12-31",
    ])
    assert.deepEqual(
      result.map((d) => d.kind),
      ["actual", "actual", "forecast", "forecast", "typical"],
    )
  })

  it("avoids forecast calls for distant trips, preserving historical results on archive failure", async () => {
    let calls = 0
    const result = await locationWeather(["2026-02-01", "2027-01-15"], now, {
      forecast: async () => {
        calls++
        throw Error()
      },
      actual: async (start) => ({ ...days, time: [start] }),
      typical: async () => {
        throw Error()
      },
    })
    assert.equal(calls, 0)
    assert.deepEqual(
      result.map((d) => d.kind),
      ["actual"],
    )
  })
})

describe("typical archive requests", () => {
  const years = archiveYears("2026-12-25")
  it("requests only the seven-day windows, merging overlapping dates", () => {
    assert.deepEqual(
      typicalRanges(["2030-01-15", "2030-01-17"], years),
      [2021, 2022, 2023, 2024, 2025].map((y) => ({ start: `${y}-01-12`, end: `${y}-01-20` })),
    )
    assert.equal(typicalRanges(["2030-01-15", "2030-07-01"], years).length, 10)
  })
  it("joins December to January without sampling outside the five completed years", () => {
    assert.deepEqual(typicalRanges(["2029-12-31", "2030-01-01"], years), [
      { start: "2021-01-01", end: "2021-01-04" },
      ...[2021, 2022, 2023, 2024].map((y) => ({ start: `${y}-12-28`, end: `${y + 1}-01-04` })),
      { start: "2025-12-28", end: "2025-12-31" },
    ])
    assert.deepEqual(
      typicalRanges(["2032-02-29"], years),
      [2021, 2022, 2023, 2024, 2025].map((y) => ({ start: `${y}-02-26`, end: `${y}-03-03` })),
    )
  })
  it("handles a merged single response and bounds fragmented requests", () => {
    const dates = Array.from({ length: 366 }, (_, i) =>
      new Date(Date.UTC(2028, 0, i + 1)).toISOString().slice(0, 10),
    )
    assert.deepEqual(typicalRanges(dates, years), [years])
    // Keeping dozens of tiny ranges for frequent returns can cost more than the entire archive.
    assert.deepEqual(
      typicalRanges(
        dates.filter((_, i) => i % 9 === 0),
        years,
      ),
      [years],
    )
    const scattered = dates.slice(31, 131).filter((_, i) => i % 9 === 0)
    assert.deepEqual(
      typicalRanges(scattered, years),
      [2021, 2022, 2023, 2024, 2025].map((y) => ({
        start: `${y}-01-29`,
        end: `${y}-05-13`,
      })),
    )
    const first = typicalWeather("2030-01-01", days)
    assert.deepEqual(typicalSummaries(["2030-01-01"], { daily: days }), [first])
    assert.deepEqual(typicalSummaries(["2030-01-01"], []), [])
    assert.deepEqual(
      typicalSummaries(
        ["2030-01-01"],
        days.time.map((date, i) => ({
          daily: {
            time: [date],
            temperature_2m_min: [days.temperature_2m_min[i]!],
            temperature_2m_max: [days.temperature_2m_max[i]!],
            precipitation_sum: [days.precipitation_sum![i]!],
          },
        })),
      ),
      [first],
    )
  })
})
it("reserves long caching for periods ending more than seven days ago", async () => {
  const ages: boolean[] = []
  for (const date of ["2026-12-17", "2026-12-18"]) {
    await locationWeather([date], new Date("2026-12-25T13:15Z"), {
      forecast: async () => {
        throw Error()
      },
      actual: async (_start, _end, finished) => {
        ages.push(finished)
        return days
      },
      typical: async () => [],
    })
  }
  assert.deepEqual(ages, [true, false])
})

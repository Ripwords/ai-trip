import assert from "node:assert/strict"
import { describe, it } from "bun:test"
import {
  buildYearRecap,
  qualifyingYears,
  recapSeasonYear,
  type RecapFlight,
  type RecapInput,
  type RecapTrip,
} from "./recap"

const NOW = new Date("2026-12-07T12:00:00Z")

function trip(overrides: Partial<RecapTrip> = {}): RecapTrip {
  return {
    id: "t1",
    startDate: "2026-03-10",
    endDate: "2026-03-15",
    countryCode: "JP",
    status: "active",
    role: "owner",
    ...overrides,
  }
}

let nextId = 0
function flight(overrides: Partial<RecapFlight> = {}): RecapFlight {
  nextId += 1
  return {
    id: `f${nextId}`,
    flightNumber: "AK1",
    flightDate: "2026-03-10",
    airline: "AirAsia",
    departureAirport: "KUL",
    arrivalAirport: "KIX",
    departureTime: null,
    arrivalTime: null,
    status: "landed",
    departureCountry: "MY",
    arrivalCountry: "JP",
    ...overrides,
  }
}

function input(overrides: Partial<RecapInput> = {}): RecapInput {
  return { trips: [], flights: [], visitedCountries: [], nationality: "MY", ...overrides }
}

const codes = (recap: ReturnType<typeof buildYearRecap>) => recap.countries.map((c) => c.code)

describe("buildYearRecap trips", () => {
  it("counts owned and edited trips, not viewed, cancelled or future ones", () => {
    const recap = buildYearRecap(
      input({
        trips: [
          trip({ id: "a" }),
          trip({ id: "b", role: "editor", countryCode: "TH" }),
          trip({ id: "c", role: "viewer", countryCode: "FR" }),
          trip({ id: "d", status: "cancelled", countryCode: "IT" }),
          trip({ id: "e", startDate: "2026-12-20", endDate: "2026-12-27", countryCode: "AU" }),
        ],
      }),
      2026,
      NOW,
    )
    assert.equal(recap.trips, 2)
    assert.deepEqual(codes(recap).toSorted(), ["JP", "TH"])
  })

  it("counts a trip across New Year in both years, splitting its nights", () => {
    const newYear = trip({ startDate: "2025-12-29", endDate: "2026-01-03" })
    const r2025 = buildYearRecap(input({ trips: [newYear] }), 2025, NOW)
    const r2026 = buildYearRecap(input({ trips: [newYear] }), 2026, NOW)
    assert.equal(r2025.trips, 1)
    assert.equal(r2026.trips, 1)
    assert.equal(r2025.daysAway, 3) // nights of 29, 30, 31 Dec
    assert.equal(r2026.daysAway, 2) // nights of 1, 2 Jan
  })

  it("counts overlapping trips' nights once", () => {
    const recap = buildYearRecap(
      input({
        trips: [
          trip({ id: "a", startDate: "2026-03-10", endDate: "2026-03-15" }),
          trip({ id: "b", startDate: "2026-03-13", endDate: "2026-03-17", countryCode: "KR" }),
        ],
      }),
      2026,
      NOW,
    )
    assert.equal(recap.daysAway, 7) // 10th to 16th
  })

  it("counts an ongoing trip's nights only up to today", () => {
    const recap = buildYearRecap(
      input({ trips: [trip({ startDate: "2026-12-04", endDate: "2026-12-12" })] }),
      2026,
      NOW,
    )
    assert.equal(recap.daysAway, 3) // nights of 4, 5, 6 Dec
    assert.equal(recap.partial, true)
  })

  it("marks past years as complete", () => {
    assert.equal(
      buildYearRecap(
        input({ trips: [trip({ startDate: "2025-03-10", endDate: "2025-03-12" })] }),
        2025,
        NOW,
      ).partial,
      false,
    )
  })
})

describe("buildYearRecap countries", () => {
  it("adds a flight's arrival country but never the home country", () => {
    const recap = buildYearRecap(
      input({
        flights: [
          flight({ flightDate: "2026-03-10" }),
          flight({
            flightDate: "2026-03-15",
            departureAirport: "KIX",
            arrivalAirport: "KUL",
            departureCountry: "JP",
            arrivalCountry: "MY",
          }),
        ],
      }),
      2026,
      NOW,
    )
    assert.deepEqual(codes(recap), ["JP"])
  })

  it("keeps a domestic trip in the home country", () => {
    const recap = buildYearRecap(input({ trips: [trip({ countryCode: "MY" })] }), 2026, NOW)
    assert.deepEqual(codes(recap), ["MY"])
  })

  it("leaves out a connection: arriving and leaving the same country within 24 hours", () => {
    const recap = buildYearRecap(
      input({
        flights: [
          flight({
            arrivalAirport: "DXB",
            arrivalCountry: "AE",
            arrivalTime: "2026-03-10T04:00:00Z",
          }),
          flight({
            departureAirport: "DXB",
            departureCountry: "AE",
            arrivalAirport: "LHR",
            arrivalCountry: "GB",
            departureTime: "2026-03-10T09:00:00Z",
          }),
        ],
      }),
      2026,
      NOW,
    )
    assert.deepEqual(codes(recap), ["GB"])
  })

  it("counts a stopover longer than 24 hours as a visit", () => {
    const recap = buildYearRecap(
      input({
        flights: [
          flight({ arrivalCountry: "AE", arrivalTime: "2026-03-10T04:00:00Z" }),
          flight({
            departureCountry: "AE",
            arrivalCountry: "GB",
            departureTime: "2026-03-12T09:00:00Z",
            flightDate: "2026-03-12",
          }),
        ],
      }),
      2026,
      NOW,
    )
    assert.deepEqual(codes(recap).toSorted(), ["AE", "GB"])
  })

  it("treats a same-or-next-day onward flight as a connection when times are unknown", () => {
    const recap = buildYearRecap(
      input({
        flights: [
          flight({ arrivalCountry: "AE", flightDate: "2026-03-10" }),
          flight({ departureCountry: "AE", arrivalCountry: "GB", flightDate: "2026-03-11" }),
        ],
      }),
      2026,
      NOW,
    )
    assert.deepEqual(codes(recap), ["GB"])
  })

  it("adds dated visited-country records in the year, but not layover or undated ones", () => {
    const recap = buildYearRecap(
      input({
        trips: [trip()],
        visitedCountries: [
          {
            countryCode: "vn",
            countryName: "Vietnam",
            visitType: "visited",
            visitedAt: "2026-05-01",
          },
          {
            countryCode: "QA",
            countryName: "Qatar",
            visitType: "layover",
            visitedAt: "2026-05-01",
          },
          { countryCode: "FR", countryName: "France", visitType: "visited", visitedAt: null },
          {
            countryCode: "IT",
            countryName: "Italy",
            visitType: "visited",
            visitedAt: "2025-05-01",
          },
        ],
      }),
      2026,
      NOW,
    )
    assert.deepEqual(codes(recap).toSorted(), ["JP", "VN"])
  })

  it("names countries from the country table", () => {
    const recap = buildYearRecap(input({ trips: [trip()] }), 2026, NOW)
    assert.deepEqual(recap.countries, [{ code: "JP", name: "Japan" }])
  })
})

describe("buildYearRecap flights", () => {
  it("counts flown flights in the year, with distance and the longest one", () => {
    const recap = buildYearRecap(
      input({
        flights: [
          flight({ departureAirport: "KUL", arrivalAirport: "SIN" }),
          flight({ departureAirport: "SIN", arrivalAirport: "LHR", arrivalCountry: "GB" }),
          flight({ departureAirport: "KUL", arrivalAirport: "XXX", arrivalCountry: null }),
          flight({ flightDate: "2026-12-20" }),
          flight({ status: "cancelled" }),
          flight({ flightDate: "2025-06-01" }),
        ],
      }),
      2026,
      NOW,
    )
    assert.equal(recap.flights, 3)
    assert.ok(recap.distanceKm > 11_000 && recap.distanceKm < 11_400, String(recap.distanceKm))
    assert.ok(
      recap.longestFlightKm! > 10_800 && recap.longestFlightKm! < 10_950,
      String(recap.longestFlightKm),
    )
    assert.equal(recap.earthLaps, null) // under half a lap
  })

  it("expresses big distances as laps of the Earth", () => {
    const longHaul = Array.from({ length: 4 }, () =>
      flight({ departureAirport: "SIN", arrivalAirport: "LHR", arrivalCountry: "GB" }),
    )
    const recap = buildYearRecap(input({ flights: longHaul }), 2026, NOW)
    assert.equal(recap.earthLaps, 1.1)
  })

  it("reports no longest flight when no distance is known", () => {
    const recap = buildYearRecap(
      input({ flights: [flight({ departureAirport: null, arrivalAirport: null })] }),
      2026,
      NOW,
    )
    assert.equal(recap.longestFlightKm, null)
    assert.equal(recap.distanceKm, 0)
  })
})

describe("qualifyingYears", () => {
  it("lists years with a counted trip or a flown flight, newest first", () => {
    const years = qualifyingYears(
      input({
        trips: [
          trip({ startDate: "2024-01-01", endDate: "2024-01-03" }),
          trip({ role: "viewer", startDate: "2023-01-01", endDate: "2023-01-02" }),
        ],
        flights: [flight({ flightDate: "2026-02-01" }), flight({ flightDate: "2027-01-01" })],
        visitedCountries: [
          {
            countryCode: "FR",
            countryName: "France",
            visitType: "visited",
            visitedAt: "2022-01-01",
          },
        ],
      }),
      NOW,
    )
    assert.deepEqual(years, [2026, 2024])
  })
})

describe("recapSeasonYear", () => {
  it("offers this year in December and last year in January, nothing otherwise", () => {
    assert.equal(recapSeasonYear("2026-12-07"), 2026)
    assert.equal(recapSeasonYear("2027-01-20"), 2026)
    assert.equal(recapSeasonYear("2026-06-01"), null)
    assert.equal(recapSeasonYear(""), null)
  })
})

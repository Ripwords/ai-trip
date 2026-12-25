import { describe, expect, test } from "bun:test"
import { peakPeriodsOn } from "./peak-periods"

const ids = (country: string, date: string) => peakPeriodsOn(country, date).map((p) => p.id)

/** First and last day a period covers, found by walking the year. */
function span(country: string, id: string, aroundDate: string) {
  return peakPeriodsOn(country, aroundDate).find((p) => p.id === id)
}

describe("peakPeriodsOn", () => {
  test.each([
    ["JP", "golden-week", "2027-05-01", "2027-04-29", "2027-05-05"],
    ["JP", "obon", "2027-08-14", "2027-08-13", "2027-08-16"],
    ["JP", "japan-new-year", "2027-01-02", "2026-12-29", "2027-01-03"],
    // 3 May 2026 is a Sunday, so 6 May is a day off as well.
    ["JP", "golden-week", "2026-05-06", "2026-04-29", "2026-05-06"],
    ["CN", "lunar-new-year", "2027-02-13", "2027-02-05", "2027-02-13"],
    ["CN", "lunar-new-year", "2026-02-15", "2026-02-15", "2026-02-23"],
    ["CN", "lunar-new-year", "2028-01-26", "2028-01-25", "2028-02-01"],
    ["HK", "lunar-new-year", "2027-02-06", "2027-02-05", "2027-02-08"],
    // New moon falls after midnight in Seoul in 2027, a day later than in Beijing.
    ["KR", "lunar-new-year", "2027-02-07", "2027-02-06", "2027-02-08"],
    ["VN", "lunar-new-year", "2027-02-06", "2027-02-05", "2027-02-09"],
    ["CN", "china-national-day", "2027-10-05", "2027-10-01", "2027-10-07"],
    ["TH", "songkran", "2027-04-14", "2027-04-13", "2027-04-15"],
    ["AE", "ramadan", "2027-02-20", "2027-02-08", "2027-03-08"],
    ["MY", "eid-al-fitr", "2027-03-10", "2027-03-09", "2027-03-13"],
    ["MY", "ramadan", "2027-03-09", "2027-02-08", "2027-03-09"],
    ["TR", "eid-al-fitr", "2027-03-10", "2027-03-08", "2027-03-12"],
    ["ID", "eid-al-fitr", "2027-03-10", "2027-03-09", "2027-03-13"],
    ["TR", "eid-al-adha", "2027-05-17", "2027-05-15", "2027-05-19"],
    ["DE", "christmas", "2027-01-01", "2026-12-24", "2027-01-01"],
    ["IT", "easter", "2027-03-28", "2027-03-26", "2027-03-29"],
    ["ES", "easter", "2027-03-23", "2027-03-21", "2027-03-29"],
    ["GR", "easter", "2027-05-02", "2027-04-30", "2027-05-03"],
    ["US", "thanksgiving", "2027-11-25", "2027-11-24", "2027-11-28"],
    ["IN", "diwali", "2027-10-29", "2027-10-27", "2027-10-31"],
  ])("%s %s on %s", (country, id, date, from, to) => {
    expect(span(country, id, date)).toMatchObject({ from, to })
  })

  test("holds nothing outside the period or the country", () => {
    expect(ids("JP", "2027-05-06")).toEqual([])
    expect(ids("JP", "2027-02-06")).toEqual([])
    expect(ids("AU", "2027-11-25")).toEqual([])
    expect(ids("", "2027-05-01")).toEqual([])
  })

  test("Italy, France and Spain slow down in August", () => {
    for (const c of ["IT", "FR", "ES"]) expect(ids(c, "2027-08-15")).toEqual(["august-closures"])
    expect(ids("DE", "2027-08-15")).toEqual([])
  })

  test("works for a country with no public holiday data", () => {
    expect(ids("QA", "2027-02-20")).toEqual(["ramadan"])
    expect(ids("QA", "2027-03-10")).toEqual(["eid-al-fitr"])
  })

  test("finds both Ramadans of a year that has two", () => {
    expect(ids("AE", "2030-01-10")).toEqual(["ramadan"])
    expect(ids("AE", "2030-12-28")).toEqual(["ramadan"])
    expect(ids("AE", "2031-01-05")).toEqual(["ramadan"])
  })

  test("only moon-based dates are estimates", () => {
    expect(span("AE", "ramadan", "2027-02-20")?.estimated).toBe(true)
    expect(span("IN", "diwali", "2027-10-29")?.estimated).toBe(true)
    expect(span("JP", "golden-week", "2027-05-01")?.estimated).toBe(false)
  })

  test("uses the name people use there", () => {
    expect(span("VN", "lunar-new-year", "2027-02-06")?.name).toBe("Tet (Lunar New Year)")
    expect(span("MY", "eid-al-fitr", "2027-03-10")?.name).toBe("Hari Raya Aidilfitri holidays")
  })

  test("never says that places are closed", () => {
    const seen = new Set<string>()
    for (const c of ["JP", "CN", "KR", "VN", "SG", "TH", "AE", "MY", "DE", "ES", "US", "IN"]) {
      for (let d = Date.UTC(2027, 0, 1); d < Date.UTC(2028, 0, 1); d += 86_400_000) {
        for (const p of peakPeriodsOn(c, new Date(d).toISOString().slice(0, 10))) seen.add(p.effect)
      }
    }
    expect(seen.size).toBeGreaterThan(8)
    for (const effect of seen) {
      expect(effect).not.toMatch(/\b(is|are) closed\b/)
      if (/clos/.test(effect)) expect(effect).toMatch(/\bmay\b/)
    }
  })
})

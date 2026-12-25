import { describe, expect, test } from "bun:test"
import { holidaysSupported, matchRegion, publicHolidaysOn } from "./holidays"

const names = (country: string, region: string | null, date: string) =>
  publicHolidaysOn(country, region, date).holidays.map((h) => h.name)

describe("publicHolidaysOn", () => {
  test("names a national holiday in English", () => {
    expect(publicHolidaysOn("JP", null, "2027-05-03")).toEqual({
      supported: true,
      holidays: [{ name: "Constitution Day", estimated: false, scope: "national" }],
    })
    expect(names("JP", null, "2027-05-06")).toEqual([])
  })

  test("a country with no data is unknown, not free of holidays", () => {
    for (const code of ["NP", "KH", "LA", "MM", "MV", "QA", "ZZ", ""]) {
      expect(holidaysSupported(code)).toBe(false)
      expect(publicHolidaysOn(code, null, "2027-01-01")).toEqual({ supported: false, holidays: [] })
    }
  })

  test("covers every day of a holiday that lasts several days", () => {
    for (const day of ["2027-03-09", "2027-03-10", "2027-03-11"]) {
      expect(names("TR", null, day)).toEqual(["Eid al-Fitr"])
    }
    expect(names("TR", null, "2027-03-12")).toEqual([])
  })

  test("names a holiday once when the data lists it twice", () => {
    expect(names("VN", null, "2027-02-06")).toEqual(["Vietnamese New Year Holidays"])
  })

  test("keeps the substitute day off", () => {
    expect(names("SG", null, "2027-02-08")).toEqual(["Chinese New Year (substitute day)"])
  })

  test("marks moon-based dates as estimates and uses the local name", () => {
    expect(publicHolidaysOn("MY", null, "2027-03-09").holidays).toEqual([
      { name: "Hari Raya Aidilfitri", estimated: true, scope: "national" },
    ])
    expect(publicHolidaysOn("SG", null, "2027-10-28").holidays).toEqual([
      { name: "Deepavali", estimated: true, scope: "national" },
    ])
    // Computed from the lunisolar calendar, so not an estimate.
    expect(publicHolidaysOn("CN", null, "2027-02-06").holidays[0]).toMatchObject({
      estimated: false,
    })
  })

  test("leaves out observances that are working days for most people", () => {
    expect(names("CN", null, "2027-03-08")).toEqual([])
    expect(names("CN", null, "2027-05-04")).toEqual([])
    expect(names("CN", null, "2027-06-01")).toEqual([])
    expect(names("CN", null, "2027-10-01")).toEqual(["National Day"])
  })

  test("leaves out moving feasts the data pins to one year's date", () => {
    expect(names("LK", null, "2027-11-08")).toEqual([])
    expect(names("LK", null, "2027-03-21")).toEqual([])
    expect(names("LK", null, "2027-05-01")).toEqual(["Labour Day"])
    expect(names("BD", null, "2027-10-08")).toEqual([])
    expect(names("LK", null, "2027-02-04")).not.toEqual([])
  })

  test("says when a holiday belongs to the region only", () => {
    expect(names("DE", null, "2027-01-06")).toEqual([])
    expect(publicHolidaysOn("DE", "BY", "2027-01-06").holidays).toEqual([
      { name: "Epiphany", estimated: false, scope: "regional" },
    ])
    expect(publicHolidaysOn("DE", "BY", "2027-12-25").holidays[0]?.scope).toBe("national")
  })

  test("does not shift dates with the server's timezone", () => {
    expect(names("NZ", null, "2027-02-06")).toHaveLength(1)
    expect(names("US", null, "2027-07-04")).toEqual(["Independence Day"])
    expect(names("IL", null, "2027-10-11")).toEqual(["Day of Atonement (Yom Kippur)"])
  })

  test("ignores a malformed date or region", () => {
    expect(publicHolidaysOn("JP", null, "soon").holidays).toEqual([])
    expect(names("DE", "nope", "2027-12-25")).toEqual(["Christmas Day"])
  })
})

describe("matchRegion", () => {
  const cases: [string, string, string, string | null][] = [
    ["MY", "Selangor", "Selangor", "10"],
    ["MY", "Federal Territory of Kuala Lumpur", "Federal Territory of Kuala Lumpur", "14"],
    ["MY", "Wilayah Persekutuan Kuala Lumpur", "Wilayah Persekutuan Kuala Lumpur", "14"],
    ["MY", "Penang", "Penang", "07"],
    ["MY", "Pulau Pinang", "Pulau Pinang", "07"],
    ["MY", "Johor", "Johor", "01"],
    ["MY", "Johor Darul Ta'zim", "Johor", "01"],
    ["DE", "Bavaria", "BY", "BY"],
    ["DE", "Hamburg", "HH", "HH"],
    ["US", "California", "CA", "CA"],
    ["AU", "New South Wales", "NSW", "NSW"],
    ["ES", "Catalonia", "CT", "CT"],
    ["ES", "Andalusia", "AN", "AN"],
    ["ES", "Community of Madrid", "Community of Madrid", "MD"],
    ["CH", "Zurich", "ZH", "ZH"],
    ["CH", "Canton of Bern", "BE", "BE"],
    ["IN", "Maharashtra", "MH", "MH"],
    ["IN", "Chhattisgarh", "CG", "CT"],
    ["BR", "State of São Paulo", "SP", "SP"],
    ["GB", "Scotland", "Scotland", "SCT"],
    ["AT", "Vienna", "Wien", "9"],
    ["JP", "Tokyo", "Tokyo", null],
    ["DE", "Atlantis", "??", null],
    ["KH", "Siem Reap", "Siem Reap", null],
  ]
  test.each(cases)("%s %s", (country, long, short, code) => {
    expect(matchRegion(country, { long, short })).toBe(code)
  })

  test("no region means national only", () => {
    expect(matchRegion("DE", null)).toBeNull()
  })
})

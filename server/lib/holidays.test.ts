import { describe, expect, test } from "bun:test"
import {
  holidaysSupported,
  matchRegion,
  publicHolidaysInYear,
  publicHolidaysOn,
  uncorrectedHolidaysInYear,
} from "./holidays"
import { HOLIDAY_CORRECTIONS } from "./holiday-corrections"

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
    expect(publicHolidaysOn("MY", null, "2027-03-10").holidays).toEqual([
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
    expect(names("CN", null, "2028-05-04")).toEqual([])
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

  test("a holiday the whole country has is national, whatever the region calls it", () => {
    expect(publicHolidaysOn("CH", "GE", "2027-08-01").holidays).toEqual([
      { name: "Swiss National Day", estimated: false, scope: "national" },
    ])
    expect(publicHolidaysOn("US", "AL", "2027-01-18").holidays[0]?.scope).toBe("national")
  })

  test("uses the English name where the data only has the local one", () => {
    expect(names("ES", null, "2027-10-12")).toEqual(["National Day of Spain"])
    expect(names("ES", null, "2027-12-06")).toEqual(["Constitution Day"])
    expect(names("ES", "CT", "2027-09-11")).toEqual(["National Day of Catalonia"])
    expect(names("ES", "CT", "2027-12-26")).toEqual(["St Stephen’s Day"])
  })

  test("says from when a holiday that only takes part of the day starts", () => {
    expect(publicHolidaysOn("AU", "QLD", "2027-12-24").holidays).toEqual([
      { name: "Christmas Eve", estimated: false, scope: "regional", startsAt: "18:00" },
    ])
    expect(publicHolidaysOn("TR", null, "2027-10-28").holidays[0]?.startsAt).toBe("13:00")
    expect(publicHolidaysOn("TR", null, "2027-10-29").holidays[0]).not.toHaveProperty("startsAt")
  })

  test("marks a moon-based holiday as an estimate however the data writes its date", () => {
    // Written as plain dates in the data, unlike the day before.
    expect(publicHolidaysOn("SG", null, "2028-02-28").holidays[0]?.estimated).toBe(true)
    expect(publicHolidaysOn("ID", null, "2027-12-26").holidays[0]?.estimated).toBe(true)
    expect(publicHolidaysOn("TH", null, "2026-03-03").holidays[0]?.estimated).toBe(true)
    // The replacement day moves with the holiday.
    expect(publicHolidaysOn("TH", null, "2027-02-22").holidays[0]?.estimated).toBe(true)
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

/** The official lists. Each source is linked in holiday-corrections.ts. */
describe("corrected calendars", () => {
  const listed = (country: string, region: string | null, year: number) =>
    publicHolidaysInYear(country, region, year)
      .flatMap((h) => h.dates.map((d) => `${d.slice(5)} ${h.name}`))
      .toSorted()

  test("Johor in 2027 matches the state's circular", () => {
    expect(listed("MY", "01", 2027)).toEqual([
      "01-22 Thaipusam",
      "02-06 Chinese New Year",
      "02-07 Chinese New Year",
      "02-08 First day of Ramadan",
      "02-09 Chinese New Year (substitute day)",
      "03-10 Hari Raya Aidilfitri",
      "03-11 Hari Raya Aidilfitri",
      "03-23 Sultan of Johor’s Birthday",
      "05-01 Labour Day",
      "05-17 Hari Raya Aidiladha",
      "05-20 Vesak Day",
      "06-06 Islamic New Year",
      "06-07 Yang di-Pertuan Agong’s Birthday",
      "06-08 Islamic New Year (substitute day)",
      "07-11 Hari Hol of Sultan Iskandar of Johor",
      "07-12 Hari Hol of Sultan Iskandar of Johor (substitute day)",
      "08-15 Birthday of Muhammad (Mawlid)",
      "08-16 Birthday of Muhammad (Mawlid) (substitute day)",
      "08-31 Independence Day",
      "09-16 Malaysia Day",
      "10-28 Deepavali",
      "12-25 Christmas Day",
    ])
  })

  test.each([
    ["KL", "14", "01-22", ["Thaipusam"]],
    ["Sabah", "12", "01-22", []],
    ["Melaka", "04", "02-08", ["Chinese New Year (substitute day)"]],
    ["Melaka", "04", "02-20", ["Declaration of Independence Day"]],
    ["Melaka", "04", "03-12", ["Hari Raya Aidilfitri"]],
    ["Melaka", "04", "04-15", []],
    ["Sabah", "12", "03-30", ["Sabah State Governor’s Birthday"]],
    ["Sabah", "12", "10-02", []],
    ["Perlis", "09", "07-17", []],
    ["Kelantan", "03", "05-16", ["Arafat Day"]],
    ["Terengganu", "11", "05-16", ["Arafat Day"]],
    ["Kedah", "02", "05-18", ["Hari Raya Aidiladha"]],
    ["Kelantan", "03", "09-29", ["Sultan of Kelantan’s Birthday"]],
    ["Kelantan", "03", "11-11", []],
    ["Penang", "07", "12-26", []],
    ["Kedah", "02", "12-26", ["Laylat al-Miʿraj"]],
  ])("%s (%s) on %s in 2027", (_state, region, date, expected) => {
    expect(names("MY", region, `2027-${date}`)).toEqual(expected)
  })

  test("the Emirates get their own list, without the first day of Ramadan", () => {
    expect(listed("AE", null, 2027)).toEqual([
      "01-01 New Year’s Day",
      "03-09 Eid al-Fitr",
      "03-10 Eid al-Fitr",
      "03-11 Eid al-Fitr",
      "05-15 Arafat Day",
      "05-16 Eid al-Adha",
      "05-17 Eid al-Adha",
      "05-18 Eid al-Adha",
      "06-06 Islamic New Year",
      "08-14 Birthday of Muhammad (Mawlid)",
      "12-02 National Day",
      "12-03 National Day",
    ])
    expect(publicHolidaysOn("AE", null, "2027-05-15").holidays[0]?.estimated).toBe(true)
  })

  test("Scotland, the United States, Thailand, India and China", () => {
    expect(names("GB", "SCT", "2028-01-03")).toEqual(["New Year’s Day (substitute day)"])
    expect(names("GB", "SCT", "2028-01-04")).toEqual(["January 2nd (substitute day)"])
    expect(names("US", null, "2028-11-10")).toEqual(["Veterans Day (substitute day)"])
    expect(names("TH", null, "2027-02-21")).toEqual(["Makha Bucha"])
    expect(names("TH", null, "2027-05-20")).toEqual(["Vesak Day"])
    expect(names("TH", null, "2027-07-18")).toEqual(["Asalha Puja"])
    expect(names("IN", "DL", "2026-03-04")).toEqual(["Holi"])
    expect(names("IN", "DL", "2026-11-08")).toEqual(["Diwali"])
    expect(names("IN", "MH", "2026-11-08")).toEqual([])
    expect(names("CN", null, "2027-05-05")).toEqual(["Labour Day"])
  })

  test("every correction says where it comes from", () => {
    for (const c of HOLIDAY_CORRECTIONS) expect(c.source).toMatch(/^https:\/\//)
  })

  test("every correction still changes something", () => {
    // A row the library has since fixed should be deleted, not carried along.
    for (const c of HOLIDAY_CORRECTIONS) {
      const year = c.years?.at(-1) ?? 2027
      const rules = (c.regions ?? [null, "02", "11", "01"]).flatMap((region) =>
        uncorrectedHolidaysInYear(c.country, region, year).map((h) => h.rule),
      )
      for (const rule of [...(c.remove ?? []), ...(c.shift?.rules ?? [])]) {
        expect({ source: c.source, rule, rules }).toMatchObject({
          rules: expect.arrayContaining([rule]),
        })
      }
    }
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
    // What Google really answers for these: the long form in both fields.
    ["MY", "Johor Darul Ta'zim", "Johor Darul Ta'zim", "01"],
    ["MY", "Perlis Indera Kayangan", "Perlis Indera Kayangan", "09"],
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

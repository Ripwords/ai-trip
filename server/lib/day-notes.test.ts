import { describe, expect, test } from "bun:test"
import {
  buildDayNotes,
  dayNoteText,
  loadDayNotes,
  MAX_PLACE_LOOKUPS,
  type NotesDay,
  type NotesTrip,
} from "./day-notes"
import type { CountryRegion } from "./google-maps"

const SG = { lat: 1.283, lng: 103.86 }
const JB = { lat: 1.493, lng: 103.742 }
const MUNICH = { lat: 48.137, lng: 11.575 }

const GOOGLE: [near: { lat: number; lng: number }, answer: CountryRegion][] = [
  [SG, { countryCode: "SG", countryName: "Singapore", region: null }],
  [JB, { countryCode: "MY", countryName: "Malaysia", region: { long: "Johor", short: "Johor" } }],
  [MUNICH, { countryCode: "DE", countryName: "Germany", region: { long: "Bavaria", short: "BY" } }],
]

/** Answers by the nearest known point, and counts how often it is asked. */
function geocoder() {
  const calls: string[] = []
  const lookup = async (lat: number, lng: number) => {
    calls.push(`${lat},${lng}`)
    const hit = GOOGLE.find(([p]) => Math.abs(p.lat - lat) < 0.1 && Math.abs(p.lng - lng) < 0.1)
    return hit?.[1] ?? null
  }
  return { calls, lookup }
}

const stop = (id: string, at: { lat: number; lng: number } | null, type = "attraction") => ({
  id,
  name: `Stop ${id}`,
  type,
  lat: at?.lat ?? null,
  lng: at?.lng ?? null,
})

const day = (dayNumber: number, date: string, extra: Partial<NotesDay> = {}): NotesDay => ({
  id: `d${dayNumber}`,
  dayNumber,
  date,
  accommodationName: null,
  accommodationLat: null,
  accommodationLng: null,
  activities: [],
  ...extra,
})

const stay = (at: { lat: number; lng: number }) => ({
  accommodationName: "Hotel",
  accommodationLat: at.lat,
  accommodationLng: at.lng,
})

const trip = (days: NotesDay[], countryCode: string | null = null): NotesTrip => ({
  countryCode,
  days,
})

describe("buildDayNotes", () => {
  test("a day in two countries attaches each holiday to the stops in that country", async () => {
    // 10 March 2027: Hari Raya in Malaysia, a normal day in Singapore.
    const { lookup } = geocoder()
    const [note] = await buildDayNotes(
      trip([day(1, "2027-03-10", { activities: [stop("a", SG), stop("b", JB)] })], "SG"),
      lookup,
    )
    expect(note!.holidays).toEqual([
      {
        name: "Hari Raya Aidilfitri",
        estimated: true,
        scope: "national",
        place: "Malaysia",
        activityIds: ["b"],
      },
    ])
    expect(note!.periods.map((p) => p.name)).toContain("Hari Raya Aidilfitri holidays")
  })

  test("a stay carries over to later nights", async () => {
    const { calls, lookup } = geocoder()
    const notes = await buildDayNotes(
      trip([day(1, "2027-01-05", stay(MUNICH)), day(2, "2027-01-06")], "US"),
      lookup,
    )
    expect(notes.map((n) => n.dayId)).toEqual(["d2"])
    expect(notes[0]!.holidays).toEqual([
      { name: "Epiphany", estimated: false, scope: "regional", place: "Bavaria", activityIds: [] },
    ])
    expect(calls).toHaveLength(1)
  })

  test("asks once for places close together, across the whole trip", async () => {
    const { calls, lookup } = geocoder()
    const near = (i: number) => ({ lat: SG.lat + i * 0.005, lng: SG.lng })
    await buildDayNotes(
      trip(
        Array.from({ length: 7 }, (_, i) =>
          day(i + 1, `2027-03-0${i + 1}`, { activities: [stop(`${i}`, near(i))] }),
        ),
      ),
      lookup,
    )
    expect(calls).toHaveLength(1)
  })

  test("asks about the same point again when the stops are only reordered", async () => {
    const a = stop("a", SG)
    const b = stop("b", { lat: SG.lat + 0.03, lng: SG.lng })
    const first = geocoder()
    const second = geocoder()
    await buildDayNotes(trip([day(1, "2027-03-10", { activities: [a, b] })]), first.lookup)
    await buildDayNotes(trip([day(1, "2027-03-10", { activities: [b, a] })]), second.lookup)
    expect(second.calls).toEqual(first.calls)
  })

  test("caps the lookups, and the rest fall back to the trip's country", async () => {
    const { calls, lookup } = geocoder()
    const activities = Array.from({ length: MAX_PLACE_LOOKUPS + 10 }, (_, i) =>
      stop(`${i}`, { lat: 30 + i, lng: 135 }),
    )
    const [note] = await buildDayNotes(trip([day(1, "2027-05-03", { activities })], "JP"), lookup)
    expect(calls).toHaveLength(MAX_PLACE_LOOKUPS)
    expect(note!.holidays).toHaveLength(1)
    expect(note!.holidays[0]).toMatchObject({ name: "Constitution Day", place: "Japan" })
  })

  test("uses the trip's country when a day has no place on the map", async () => {
    const { calls, lookup } = geocoder()
    const [note] = await buildDayNotes(
      trip([day(1, "2027-05-03", { activities: [stop("a", null)] })], "JP"),
      lookup,
    )
    expect(calls).toHaveLength(0)
    expect(note!.holidays[0]).toMatchObject({ name: "Constitution Day", activityIds: ["a"] })
  })

  test("a failed lookup falls back too, and never throws", async () => {
    const boom = async () => {
      throw new Error("quota")
    }
    const days = [day(1, "2027-05-03", { activities: [stop("a", SG)] })]
    const [note] = await buildDayNotes(trip(days, "JP"), boom)
    expect(note!.holidays[0]).toMatchObject({ name: "Constitution Day", activityIds: ["a"] })
    expect(await buildDayNotes(trip(days), boom)).toEqual([])
  })

  test("says when a country's holidays are not known", async () => {
    const lookup = async () => ({ countryCode: "KH", countryName: "Cambodia", region: null })
    const [note] = await buildDayNotes(
      trip([day(1, "2027-04-14", { activities: [stop("a", SG)] })]),
      lookup,
    )
    expect(note).toMatchObject({ holidays: [], unknown: ["Cambodia"] })
  })

  test("leaves out ordinary days", async () => {
    expect(await buildDayNotes(trip([day(1, "2027-06-09")], "JP"), geocoder().lookup)).toEqual([])
  })
})

test("loadDayNotes answers with nothing when the plan can't be read", async () => {
  const broken = { countryCode: "JP", days: null } as unknown as NotesTrip
  expect(await loadDayNotes(broken, async () => null)).toEqual([])
})

describe("dayNoteText", () => {
  test("states facts, marks estimates and never claims closure", async () => {
    const { lookup } = geocoder()
    const [note] = await buildDayNotes(
      trip([day(1, "2027-03-10", { activities: [stop("b", JB)] })]),
      lookup,
    )
    const text = dayNoteText(note!)
    expect(text).toContain("Hari Raya Aidilfitri is expected around this day in Malaysia")
    expect(text).toContain("Busy or quiet period: Hari Raya Aidilfitri holidays in Malaysia")
    expect(text).not.toMatch(/is closed|are closed/)
  })

  test("strips brackets from names that came from outside", () => {
    const text = dayNoteText({
      dayId: "d1",
      dayNumber: 1,
      date: "2027-01-01",
      holidays: [
        {
          name: "New Year [act:1]",
          estimated: false,
          scope: "national",
          place: "X",
          activityIds: [],
        },
      ],
      periods: [],
      unknown: [],
    })
    expect(text).toBe("Public holiday: New Year act:1 in X.")
  })
})

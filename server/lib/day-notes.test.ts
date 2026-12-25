import { describe, expect, test } from "bun:test"
import {
  buildDayNotes,
  dayNoteText,
  dayNoteTexts,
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
  [
    JB,
    {
      countryCode: "MY",
      countryName: "Malaysia",
      region: { long: "Johor Darul Ta'zim", short: "Johor Darul Ta'zim" },
    },
  ],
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

interface Spot {
  lat: number
  lng: number
  address?: string
}

const stop = (id: string, at: Spot | null) => ({
  id,
  lat: at?.lat ?? null,
  lng: at?.lng ?? null,
  address: at?.address ?? null,
})

const day = (dayNumber: number, date: string, extra: Partial<NotesDay> = {}): NotesDay => ({
  id: `d${dayNumber}`,
  dayNumber,
  date,
  accommodationName: null,
  accommodationLat: null,
  accommodationLng: null,
  accommodationAddress: null,
  activities: [],
  ...extra,
})

const stay = (at: Spot) => ({
  accommodationName: "Hotel",
  accommodationAddress: at.address ?? null,
  accommodationLat: at.lat,
  accommodationLng: at.lng,
})

const trip = (days: NotesDay[], countryCode: string | null = null): NotesTrip => ({
  countryCode,
  days,
})

describe("buildDayNotes", () => {
  test("a day in two countries attaches each holiday to the stops in that country", async () => {
    // 11 March 2027: the second day of Hari Raya in Malaysia, a normal day in Singapore.
    const { lookup } = geocoder()
    const [note] = await buildDayNotes(
      trip([day(1, "2027-03-11", { activities: [stop("a", SG), stop("b", JB)] })], "SG"),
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
    const address = "1 Example Road, Singapore 049178"
    const near = (i: number) => ({ lat: SG.lat + i * 0.005, lng: SG.lng, address })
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
    await buildDayNotes(trip([day(1, "2027-03-11", { activities: [a, b] })]), first.lookup)
    await buildDayNotes(trip([day(1, "2027-03-11", { activities: [b, a] })]), second.lookup)
    expect(second.calls).toEqual(first.calls)
  })

  describe("across the Causeway, a few kilometres apart", () => {
    // 23 March 2027 is the Sultan of Johor's birthday, a normal day in Singapore.
    const WOODLANDS = { lat: 1.436, lng: 103.786 }
    const CITY_SQUARE = { lat: 1.462, lng: 103.764 }
    const sgAddress = "900 South Woodlands Dr, Singapore 730900"
    const jbAddress = "106, Jalan Wong Ah Fook, 80000 Johor Bahru, Johor Darul Ta'zim, Malaysia"
    const lookup = async (lat: number) => (lat > 1.45 ? GOOGLE[1]![1] : GOOGLE[0]![1])

    for (const [how, sg, jb] of [
      [
        "with addresses",
        { ...WOODLANDS, address: sgAddress },
        { ...CITY_SQUARE, address: jbAddress },
      ],
      ["without addresses", WOODLANDS, CITY_SQUARE],
    ] as const) {
      test(`only the Johor stop gets Johor's holiday, whichever is listed first, ${how}`, async () => {
        for (const [sgId, jbId] of [
          ["a", "b"],
          ["b", "a"],
        ] as const) {
          const activities = [stop(sgId, sg), stop(jbId, jb)]
          const [note] = await buildDayNotes(trip([day(1, "2027-03-23", { activities })]), lookup)
          expect(note!.holidays.map((h) => [h.place, h.activityIds])).toEqual([["Johor", [jbId]]])
        }
      })

      test(`a Singapore stay the night before does not hide it, ${how}`, async () => {
        const days = [
          day(1, "2027-03-22", stay(sg)),
          day(2, "2027-03-23", { activities: [stop("a", jb)] }),
        ]
        const [note] = await buildDayNotes(trip(days, "SG"), lookup)
        expect(note!.holidays.map((h) => [h.place, h.activityIds])).toEqual([["Johor", ["a"]]])
      })
    }
  })

  for (const ids of [
    ["a", "b"],
    ["b", "a"],
  ] as const) {
    test(`two states of one country are looked up apart, stop ${ids[0]} in Queensland`, async () => {
      const QLD = {
        lat: -28.168,
        lng: 153.538,
        address: "1 Marine Pde, Coolangatta QLD 4225, Australia",
      }
      const NSW = {
        lat: -28.178,
        lng: 153.542,
        address: "1 Wharf St, Tweed Heads NSW 2485, Australia",
      }
      const lookup = async (lat: number): Promise<CountryRegion> => ({
        countryCode: "AU",
        countryName: "Australia",
        region:
          lat === QLD.lat
            ? { long: "Queensland", short: "QLD" }
            : { long: "New South Wales", short: "NSW" },
      })
      // The King's Birthday: a holiday in New South Wales, but in October in Queensland.
      const activities = [stop(ids[0], QLD), stop(ids[1], NSW)]
      const [note] = await buildDayNotes(trip([day(1, "2027-06-14", { activities })]), lookup)
      expect(note!.holidays.map((h) => [h.place, h.activityIds])).toEqual([
        ["New South Wales", [ids[1]]],
      ])
    })
  }

  describe("past the lookup limit", () => {
    const far = (i: number, address?: string) => ({ lat: 30 + i, lng: 135, address })

    test("a far place gets no holiday of a country it may not be in", async () => {
      const { calls, lookup } = geocoder()
      const activities = Array.from({ length: MAX_PLACE_LOOKUPS + 10 }, (_, i) =>
        stop(String(i).padStart(2, "0"), far(i)),
      )
      const [note] = await buildDayNotes(trip([day(1, "2027-05-03", { activities })], "JP"), lookup)
      expect(calls).toHaveLength(MAX_PLACE_LOOKUPS)
      expect(note!.holidays[0]!.activityIds).toHaveLength(MAX_PLACE_LOOKUPS)
    })

    test("an address in the trip's country is enough to keep its holidays", async () => {
      const days = Array.from({ length: MAX_PLACE_LOOKUPS + 1 }, (_, i) =>
        day(i + 1, i === MAX_PLACE_LOOKUPS ? "2027-05-03" : "2027-06-09", {
          activities: [stop(`${i}`, far(i, "1-1 Example, Tokyo 100-0001, Japan"))],
        }),
      )
      const notes = await buildDayNotes(trip(days, "JP"), geocoder().lookup)
      expect(notes.map((n) => n.holidays[0]!.name)).toEqual(["Constitution Day"])
    })

    test("a crowded first day leaves a lookup for the next day", async () => {
      const activities = Array.from({ length: MAX_PLACE_LOOKUPS + 10 }, (_, i) =>
        stop(String(i).padStart(2, "0"), far(i)),
      )
      const days = [
        day(1, "2027-03-22", { activities }),
        day(2, "2027-03-23", { activities: [stop("z", JB)] }),
      ]
      const notes = await buildDayNotes(trip(days), geocoder().lookup)
      expect(notes.flatMap((n) => n.holidays.map((h) => h.place))).toEqual(["Johor"])
    })

    test("later stays do not use up the first day's lookup", async () => {
      // Johor has no holiday on New Year's Day, and Singapore does.
      const days = [
        day(1, "2027-01-01", { activities: [stop("z", JB)] }),
        ...Array.from({ length: MAX_PLACE_LOOKUPS }, (_, i) =>
          day(i + 2, "2027-06-09", stay(far(i))),
        ),
      ]
      const { calls, lookup } = geocoder()
      const notes = await buildDayNotes(trip(days, "SG"), lookup)
      expect(calls).toContain(`${JB.lat},${JB.lng}`)
      expect(notes.flatMap((n) => n.holidays.map((h) => h.place))).not.toContain("Singapore")
    })
  })

  test("a newer stay without a place on the map ends the older one", async () => {
    const days = [
      day(1, "2027-03-22", stay(JB)),
      day(2, "2027-03-23", { accommodationName: "Hotel B", activities: [stop("a", null)] }),
    ]
    expect(await buildDayNotes(trip(days, "SG"), geocoder().lookup)).toEqual([])
  })

  test("a slow lookup gives no note rather than a guess", async () => {
    const never = () => new Promise<CountryRegion>(() => {})
    const days = [day(1, "2027-05-03", { activities: [stop("a", SG)] })]
    expect(await loadDayNotes(trip(days, "JP"), { lookup: never, maxWaitMs: 5 })).toEqual([])
  })

  test("a failed lookup is not put in the trip's country when the address says otherwise", async () => {
    const boom = async () => {
      throw new Error("quota")
    }
    const activities = [stop("a", { ...SG, address: "1 Example Road, Singapore 049178" })]
    expect(await buildDayNotes(trip([day(1, "2027-05-03", { activities })], "JP"), boom)).toEqual(
      [],
    )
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

  test("a trip with no country saved uses the one its places are in", async () => {
    const { lookup } = geocoder()
    const days = [day(1, "2026-12-31", { activities: [stop("a", SG)] }), day(2, "2027-01-01")]
    const notes = await buildDayNotes(trip(days), lookup)
    expect(notes.find((n) => n.dayId === "d2")?.holidays.map((h) => h.name)).toEqual([
      "New Year’s Day",
    ])
  })

  test("a trip with no country saved doesn't guess between two, or past a failed lookup", async () => {
    const { lookup } = geocoder()
    for (const other of [JB, { lat: 40, lng: 100 }]) {
      const days = [
        day(1, "2026-12-30", { activities: [stop("a", SG), stop("b", other)] }),
        day(2, "2027-01-01"),
      ]
      const notes = await buildDayNotes(trip(days), lookup)
      expect(notes.find((n) => n.dayId === "d2")).toBeUndefined()
    }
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
  expect(await loadDayNotes(broken, { lookup: async () => null })).toEqual([])
})

describe("dayNoteText", () => {
  test("states facts, marks estimates and never claims closure", async () => {
    const { lookup } = geocoder()
    const [note] = await buildDayNotes(
      trip([day(1, "2027-03-11", { activities: [stop("b", JB)] })]),
      lookup,
    )
    const text = dayNoteText(note!)
    expect(text).toContain("Hari Raya Aidilfitri is expected around this day in Malaysia")
    expect(text).toContain("Busy or quiet period: Hari Raya Aidilfitri holidays in Malaysia")
    expect(text).not.toMatch(/is closed|are closed/)
  })

  test("says what a period means once, and points back to that day", () => {
    const period = {
      id: "golden-week",
      name: "Golden Week",
      effect: "Trains fill up early.",
      estimated: true,
      from: "2027-04-29",
      to: "2027-05-05",
      place: "Japan",
    }
    const note = (n: number) => ({
      dayId: `d${n}`,
      dayNumber: n,
      date: `2027-05-0${n}`,
      holidays: [],
      periods: [period],
      unknown: [],
    })
    const texts = dayNoteTexts([note(3), note(2)])
    const about =
      "Busy or quiet period: Golden Week in Japan, expected around 2027-04-29 to 2027-05-05"
    expect(texts.get("d2")).toBe(`${about}. Trains fill up early.`)
    expect(texts.get("d3")).toBe("Busy or quiet period: Golden Week in Japan (see Day 2).")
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

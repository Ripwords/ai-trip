import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { computed, ref } from "vue"
import { todayCard, type TodayTrip } from "./today-card"

type Stop = NonNullable<NonNullable<TodayTrip["days"]>[number]["activities"]>[number]

const stop = (name: string, suggestedTime: string | null = null, sortOrder = 0): Stop => ({
  name,
  suggestedTime,
  address: `${name} Road`,
  sortOrder,
})

/** Penang, 20 to 24 December, with these stops on each day. */
function penang(stops: Record<string, Stop[]> = {}, over: Partial<TodayTrip> = {}): TodayTrip {
  const dates = ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]
  return {
    id: "penang",
    destination: "Penang, Malaysia",
    startDate: dates[0]!,
    endDate: dates.at(-1)!,
    status: "active",
    days: dates.map((date, i) => ({
      id: `day-${i + 1}`,
      dayNumber: i + 1,
      date,
      activities: stops[date] ?? [],
    })),
    ...over,
  }
}

const NOON = 12 * 60
const D3 = "2026-12-22"

describe("todayCard", () => {
  it("shows nothing before or after a trip", () => {
    assert.equal(todayCard([penang()], "2026-12-19", NOON), null)
    assert.equal(todayCard([penang()], "2026-12-25", NOON), null)
    assert.equal(todayCard([], D3, NOON), null)
  })

  it("names the place, the day and the next timed stop", () => {
    const trip = penang({ [D3]: [stop("Temple", "09:00"), stop("Lunch", "13:00", 1)] })
    assert.deepEqual(todayCard([trip], D3, NOON), {
      tripId: "penang",
      dayId: "day-3",
      title: "Penang",
      dayNumber: 3,
      dayCount: 5,
      next: { name: "Lunch", time: "13:00", address: "Lunch Road" },
      note: null,
      alsoNow: [],
      scene: "rail",
    })
  })

  it("shows the scenery of the country the trip is in", () => {
    assert.equal(todayCard([penang({}, { countryCode: "MV" })], D3, NOON)?.scene, "coast")
  })

  it("covers the first and the last day", () => {
    assert.equal(todayCard([penang()], "2026-12-20", NOON)?.dayNumber, 1)
    assert.equal(todayCard([penang()], "2026-12-24", NOON)?.dayNumber, 5)
  })

  it("picks the soonest time, not the first in the list", () => {
    const trip = penang({ [D3]: [stop("Dinner", "19:00"), stop("Tea", "15:30", 1)] })
    assert.equal(todayCard([trip], D3, NOON)?.next?.name, "Tea")
  })

  it("still shows a stop that starts this minute", () => {
    const trip = penang({ [D3]: [stop("Lunch", "12:00")] })
    assert.equal(todayCard([trip], D3, NOON)?.next?.name, "Lunch")
  })

  it("says so when the day has no stops", () => {
    const card = todayCard([penang()], D3, NOON)
    assert.equal(card?.note, "none-planned")
    assert.equal(card?.next, null)
  })

  it("says so after the last timed stop", () => {
    const trip = penang({ [D3]: [stop("Market"), stop("Temple", "09:00", 1)] })
    const card = todayCard([trip], D3, NOON)
    assert.equal(card?.note, "all-done")
    assert.equal(card?.next, null)
  })

  it("gives the first stop with no time when none has one", () => {
    const trip = penang({ [D3]: [stop("Second", null, 1), stop("First", "", 0)] })
    assert.deepEqual(todayCard([trip], D3, NOON)?.next, {
      name: "First",
      time: null,
      address: "First Road",
    })
  })

  it("does not call the day finished when an untimed stop follows the last timed one", () => {
    const trip = penang({ [D3]: [stop("Temple", "09:00"), stop("Night walk", null, 1)] })
    const card = todayCard([trip], D3, NOON)
    assert.equal(card?.next?.name, "Night walk")
    assert.equal(card?.note, null)
  })

  it("leads with the trip that started later and names the other", () => {
    const long = penang({}, { id: "long", startDate: "2026-12-01", endDate: "2026-12-30" })
    const card = todayCard([long, penang()], D3, NOON)
    assert.equal(card?.tripId, "penang")
    assert.deepEqual(card?.alsoNow, ["long"])
  })

  it("shows nothing when the trip has no row for today", () => {
    assert.equal(todayCard([penang({}, { days: [] })], D3, NOON), null)
  })

  it("ignores cancelled trips and trips without dates", () => {
    assert.equal(todayCard([penang({}, { status: "cancelled" })], D3, NOON), null)
    assert.equal(todayCard([penang({}, { startDate: null, endDate: null })], D3, NOON), null)
  })

  it("moves to the next day when today changes", () => {
    const today = ref(D3)
    const card = computed(() => todayCard([penang()], today.value, NOON))
    assert.equal(card.value?.dayId, "day-3")
    today.value = "2026-12-23"
    assert.equal(card.value?.dayId, "day-4")
  })
})

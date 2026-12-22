import { describe, expect, it } from "bun:test"
import type { Proposal } from "./discuss-sse"
import { replacedCards, rivalOf } from "./proposal-rivals"

const base = (id: string, dayId = "d1") => ({ id, dayId, summary: "" })
const add = (id: string, time?: string, dayId?: string): Proposal => ({
  ...base(id, dayId),
  kind: "add-activities",
  payload: { activities: [{ name: id, ...(time ? { suggestedTime: time } : {}) }] },
})
const remove = (id: string, stop: string, dayId?: string): Proposal => ({
  ...base(id, dayId),
  kind: "remove-activities",
  payload: { activityIds: [stop] },
})
const swap = (id: string, stop: string, name: string): Proposal => ({
  ...base(id),
  kind: "swap-activity",
  payload: { activityId: stop, activity: { name } },
})
const need = (id: string): Proposal => ({
  ...base(id),
  kind: "remember",
  payload: { text: "vegetarian" },
})

describe("rivalOf", () => {
  it("pairs cards that change the same stop on the same day", () => {
    expect(rivalOf(swap("a", "ueno", "Yanaka"), swap("b", "ueno", "Nezu"))).toBe(true)
    expect(rivalOf(remove("a", "ueno"), swap("b", "ueno", "Nezu"))).toBe(true)
    expect(rivalOf(remove("a", "ueno"), remove("b", "ginza"))).toBe(false)
    expect(rivalOf(remove("a", "ueno"), remove("b", "ueno", "d2"))).toBe(false)
  })

  it("pairs two drafts for a day, but never a draft with a chat suggestion", () => {
    const draft = (id: string, time: string, dayId?: string) => ({
      ...add(id, time, dayId),
      draft: true,
    })
    expect(rivalOf(draft("a", "10:00"), draft("b", "19:00"))).toBe(true)
    expect(rivalOf(draft("a", "10:00"), draft("b", "10:00", "d2"))).toBe(false)
    expect(rivalOf(draft("a", "19:00"), add("b", "19:00"))).toBe(false)
  })

  it("pairs two additions in the same hour", () => {
    expect(rivalOf(add("a", "19:00"), add("b", "19:30"))).toBe(true)
    expect(rivalOf(add("a", "19:00"), add("b", "20:00"))).toBe(false)
    expect(rivalOf(add("a", "19:00"), add("b", "19:00", "d2"))).toBe(false)
    expect(rivalOf(add("a"), add("b"))).toBe(false)
  })

  it("pairs two stays for one day, and never pairs a need to remember", () => {
    const stay = (id: string): Proposal => ({
      ...base(id),
      kind: "set-accommodation",
      payload: { name: id, address: null, lat: null, lng: null, placeId: null },
    })
    expect(rivalOf(stay("a"), stay("b"))).toBe(true)
    expect(rivalOf(need("a"), need("b"))).toBe(false)
  })
})

describe("replacedCards", () => {
  const pending = () => "pending" as const

  it("retires the older of two rivals from different replies", () => {
    const messages = [
      { proposals: [swap("old", "ueno", "Yanaka")] },
      {},
      { proposals: [swap("new", "ueno", "Nezu")] },
    ]
    expect([...replacedCards(messages, pending)]).toEqual(["old"])
  })

  it("keeps both choices offered in one reply", () => {
    const messages = [{ proposals: [add("a", "19:00"), add("b", "19:00")] }]
    expect(replacedCards(messages, pending).size).toBe(0)
  })

  it("brings the older card back once the newer one is dismissed", () => {
    const messages = [
      { proposals: [remove("old", "ueno")] },
      { proposals: [remove("new", "ueno")] },
    ]
    const state = (_: unknown, id: string) => (id === "new" ? "dismissed" : "pending")
    expect(replacedCards(messages, state).size).toBe(0)
  })

  it("leaves a card alone that was already applied", () => {
    const messages = [
      { proposals: [remove("old", "ueno")] },
      { proposals: [remove("new", "ueno")] },
    ]
    const state = (_: unknown, id: string) => (id === "old" ? "applied" : "pending")
    expect(replacedCards(messages, state).size).toBe(0)
  })
})

;(globalThis as { defineCachedFunction?: unknown }).defineCachedFunction = (fn: unknown) => fn
;(
  globalThis as { createError?: (input: { statusCode?: number; message?: string }) => Error }
).createError = (input) => Object.assign(new Error(input.message ?? ""), input)
process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { AIActivity } from "./ai"
import type { DraftDeps, DraftInput } from "./draft-stops"

const { draftStops } = await import("./draft-stops")

const DAY = "33333333-3333-4333-8333-333333333333"

const idea = (name: string, suggestedTime: string): AIActivity => ({
  name,
  type: "attraction",
  description: `${name} text`,
  suggestedTime,
  estimatedDurationMinutes: 60,
  costEstimate: 0,
  tags: [],
})

const stop = (id: string, name: string, suggestedTime: string, sortOrder: number) => ({
  id,
  name,
  type: "attraction",
  suggestedTime,
  sortOrder,
  estimatedDurationMinutes: 60,
  lat: 35.7,
  lng: 139.7,
})

function setup(ideas: AIActivity[], over: Partial<DraftDeps> = {}, day = {}) {
  const calls: string[] = []
  const stored: { content: string; proposals: unknown[] }[] = []
  const input: DraftInput = {
    day: {
      id: DAY,
      dayNumber: 2,
      date: "2027-01-11",
      activities: [stop("a", "Senso-ji", "10:00", 0), stop("b", "Ueno Park", "17:00", 1)],
      ...day,
    },
    location: "Tokyo",
    transportMode: "driving",
    startLocation: null,
  }
  const deps: DraftDeps = {
    suggest: async () => ideas,
    enrich: async (ai) => ({
      enrichmentFailures: 0,
      days: ai.days.map((d) => ({
        ...d,
        activities: d.activities.map((a) => ({
          ...a,
          placeId: a.name === "Nowhere" ? null : `place-${a.name}`,
          lat: a.name === "Nowhere" ? null : 35.71,
          lng: a.name === "Nowhere" ? null : 139.71,
          rating: null,
          address: "Tokyo",
          photos: [],
          openingHours: [],
          priceLevel: null,
        })),
      })),
    }),
    fetchMatrix: async (from, to) =>
      from.map(() => to.map(() => ({ duration: { text: "10 mins", value: 600 } }))) as never,
    store: async (turn) => {
      calls.push("store")
      stored.push(turn)
      return "message-1"
    },
    charge: async () => void calls.push("charge"),
    refund: async () => void calls.push("refund"),
    ...over,
  }
  return { input, deps, calls, stored }
}

describe("draftStops", () => {
  it("stores one suggestion card and hands back the same one", async () => {
    const { input, deps, calls, stored } = setup([idea("Kiyomizu Kannon-do", "13:00")])
    const result = await draftStops(input, deps)
    assert.deepEqual(calls, ["charge", "store"])
    assert.equal(stored.length, 1)
    assert.deepEqual(stored[0]?.proposals, [result.proposal])
    assert.equal(result.messageId, "message-1")
    assert.equal(result.proposal?.kind, "add-activities")
    assert.equal(result.proposal?.draft, true)
    assert.equal(result.proposal?.dayId, DAY)
    assert.match(result.proposal?.id ?? "", /^[0-9a-f-]{36}$/)
    const [only] = result.proposal?.payload.activities ?? []
    assert.equal(only?.name, "Kiyomizu Kannon-do")
    assert.equal(only?.placeId, "place-Kiyomizu Kannon-do")
    assert.equal(only?.suggestedTime, "13:00")
    assert.equal(result.message, "1 stop suggested for Day 2. Nothing is saved yet.")
  })

  it("gives the credit back and stores nothing when nothing new fits", async () => {
    const { input, deps, calls } = setup([idea("Senso-ji", "13:00")])
    const result = await draftStops(input, deps)
    assert.equal(result.proposal, null)
    assert.equal(result.messageId, null)
    assert.equal(result.message, "Nothing new fits Day 2. No credit used.")
    assert.deepEqual(calls, ["charge", "refund"])
  })

  it("gives the credit back when the card can't be stored", async () => {
    const { input, deps, calls } = setup([idea("Yanaka", "13:00")], {
      store: async () => {
        throw new Error("db down")
      },
    })
    await assert.rejects(draftStops(input, deps), { statusCode: 500 })
    assert.deepEqual(calls, ["charge", "refund"])
  })

  it("refunds and never charges extra when the AI fails", async () => {
    const { input, deps, calls } = setup([], {
      suggest: async () => {
        throw new Error("timeout")
      },
    })
    await assert.rejects(draftStops(input, deps), { statusCode: 502 })
    assert.deepEqual(calls, ["refund"])
  })

  it("refunds when Google finds none of the places", async () => {
    const { input, deps, calls } = setup([idea("Nowhere", "13:00")])
    await assert.rejects(draftStops(input, deps), { statusCode: 422 })
    assert.deepEqual(calls, ["charge", "refund"])
  })

  it("names what Google could not find beside what it could", async () => {
    const { input, deps } = setup([idea("Yanaka", "13:00"), idea("Nowhere", "15:00")])
    const result = await draftStops(input, deps)
    assert.equal(result.proposal?.payload.activities.length, 1)
    assert.match(result.message, /Couldn't find Nowhere on Google Maps\./)
  })

  it("spaces out the stops of an empty day, leaving time to travel", async () => {
    const { input, deps } = setup(
      [idea("Yanaka", "10:00"), idea("Nezu", "10:30")],
      {},
      { activities: [] },
    )
    const result = await draftStops(input, deps)
    const times = result.proposal?.payload.activities.map((a) => a.suggestedTime)
    assert.equal(times?.[0], "10:00")
    assert.ok((times?.[1] ?? "") >= "11:10", `second stop at ${times?.[1]}`)
  })

  const enrichWith =
    (facts: Record<string, { placeId?: string; placeName?: string; openingHours?: string[] }>) =>
    async (ai: Parameters<DraftDeps["enrich"]>[0]) => ({
      enrichmentFailures: 0,
      days: ai.days.map((d) => ({
        ...d,
        activities: d.activities.map((a) => ({
          ...a,
          placeId: `place-${a.name}`,
          lat: 35.71,
          lng: 139.71,
          rating: null,
          address: "Tokyo",
          photos: [],
          openingHours: [],
          priceLevel: null,
          ...facts[a.name],
        })),
      })),
    })
  const names = (result: Awaited<ReturnType<typeof draftStops>>) =>
    result.proposal?.payload.activities.map((a) => a.name)

  it("leaves out a place that is closed that weekday, on an empty day too, and says so", async () => {
    const { input, deps } = setup(
      [idea("Yanaka", "10:00"), idea("Ghibli Museum", "13:00")],
      { enrich: enrichWith({ "Ghibli Museum": { openingHours: ["Monday: Closed"] } }) },
      { activities: [] },
    )
    const result = await draftStops(input, deps)
    assert.deepEqual(names(result), ["Yanaka"])
    assert.match(result.message, /Ghibli Museum is usually closed that day\./)
  })

  it("leaves out a place the trip or this draft already has under another name", async () => {
    const { input, deps } = setup(
      [idea("Ain Soph Journey", "12:00"), idea("Vegan lunch", "13:30"), idea("Teien", "15:00")],
      {
        enrich: enrichWith({
          "Vegan lunch": { placeId: "place-Ain Soph Journey" },
          Teien: { placeId: "place-teien" },
        }),
      },
      { activities: [] },
    )
    input.otherStops = [{ name: "Tokyo Metropolitan Teien Art Museum", placeId: "place-teien" }]
    const result = await draftStops(input, deps)
    assert.deepEqual(names(result), ["Ain Soph Journey"])
    assert.match(result.message, /Already in the trip: Vegan lunch, Teien\./)
  })

  it("lets a hotel or station repeat across days", async () => {
    const { input, deps } = setup(
      [{ ...idea("Tokyo Station", "10:00"), type: "transport" }],
      {},
      { activities: [] },
    )
    input.otherStops = [{ name: "Tokyo Station", placeId: "place-Tokyo Station" }]
    assert.deepEqual(names(await draftStops(input, deps)), ["Tokyo Station"])
  })

  it("shows the real place's name, not the model's description of it", async () => {
    const { input, deps } = setup(
      [idea("Vegetarian lunch in Kichijoji", "12:00")],
      {
        enrich: enrichWith({ "Vegetarian lunch in Kichijoji": { placeName: "Ain Soph. Journey" } }),
      },
      { activities: [] },
    )
    assert.deepEqual(names(await draftStops(input, deps)), ["Ain Soph. Journey"])
  })
})

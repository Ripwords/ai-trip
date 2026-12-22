import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { buildDaySnapshot, captureDay, useDayUndo } from "./useDayUndo"

describe("buildDaySnapshot", () => {
  it("maps loaded activities to the restore snapshot shape", () => {
    const snap = buildDaySnapshot([
      {
        name: "Marble Mountains",
        placeId: "p1",
        type: "attraction",
        description: "caves",
        lat: 16.0,
        lng: 108.2,
        address: "Da Nang",
        rating: "4.5",
        priceLevel: 2,
        openingHours: ["Mon 8-5"],
        photos: [],
        suggestedTime: "09:00",
        estimatedDurationMinutes: 90,
        costEstimate: "10",
        tags: ["nature"],
        sortOrder: 0,
        notes: null,
        actualCost: null,
        source: "user",
        locked: true,
        extraneous: "ignored",
      },
    ])
    assert.equal(snap.length, 1)
    assert.equal(snap[0]!.name, "Marble Mountains")
    assert.equal(snap[0]!.sortOrder, 0)
    assert.equal(snap[0]!.source, "user")
    assert.equal(snap[0]!.locked, true)
    assert.equal("extraneous" in snap[0]!, false)
  })

  // B7: the id is what lets the restore update a surviving activity in place
  // instead of re-creating it, which cascaded away its comments and votes.
  it("carries each activity's id so the restore can keep it", () => {
    const [withId, withoutId] = buildDaySnapshot([
      { id: "11111111-1111-4111-8111-111111111111", name: "Senso-ji", sortOrder: 0 },
      { name: "Unsaved", sortOrder: 1 },
    ])
    assert.equal(withId!.id, "11111111-1111-4111-8111-111111111111")
    assert.equal(withoutId!.id, undefined)
  })
})

describe("useDayUndo", () => {
  const original = globalThis.$fetch
  afterEach(() => {
    globalThis.$fetch = original
  })

  function stubFetch(reply: () => Promise<unknown>) {
    const bodies: { expectedContent?: string; activities: { name: string }[] }[] = []
    globalThis.$fetch = ((_url: string, options: { body: (typeof bodies)[number] }) => {
      bodies.push(options.body)
      return reply()
    }) as unknown as typeof globalThis.$fetch
    return bodies
  }
  const day = (name: string) => captureDay({ activities: [{ id: "a", name, sortOrder: 0 }] })

  it("tells the server what the day looked like right after the change", async () => {
    const bodies = stubFetch(async () => ({}))
    const undo = useDayUndo("t")
    undo.remember("d1", day("Before"), "content-1")
    assert.equal(await undo.restore("d1"), "restored")
    assert.equal(bodies[0]?.expectedContent, "content-1")
    assert.equal(bodies[0]?.activities[0]?.name, "Before")
    assert.equal(await undo.restore("d1"), "unavailable")
  })

  it("reports a day that changed since, and stops offering that Undo", async () => {
    stubFetch(() => Promise.reject(Object.assign(new Error("409"), { statusCode: 409 })))
    const undo = useDayUndo("t")
    undo.remember("d1", day("Before"), "content-1")
    assert.equal(await undo.restore("d1"), "changed")
    assert.equal(await undo.restore("d1"), "unavailable")
  })

  it("keeps the Undo when the request itself fails, so it can be tried again", async () => {
    let fail = true
    stubFetch(() => (fail ? Promise.reject(new Error("offline")) : Promise.resolve({})))
    const undo = useDayUndo("t")
    undo.remember("d1", day("Before"), "content-1")
    await assert.rejects(undo.restore("d1"))
    fail = false
    assert.equal(await undo.restore("d1"), "restored")
  })

  it("still offers Undo after the page is reloaded", async () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    }
    Object.defineProperty(globalThis, "sessionStorage", { value: storage, configurable: true })
    try {
      const bodies = stubFetch(async () => ({}))
      useDayUndo("t").remember("d1", day("Before"), "content-1")
      assert.equal(await useDayUndo("other-trip").restore("d1"), "unavailable")
      assert.equal(await useDayUndo("t").restore("d1"), "restored")
      assert.equal(bodies[0]?.expectedContent, "content-1")
      assert.equal(await useDayUndo("t").restore("d1"), "unavailable")
    } finally {
      Reflect.deleteProperty(globalThis, "sessionStorage")
    }
  })
})

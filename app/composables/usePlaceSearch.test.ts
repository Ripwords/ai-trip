import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test"
import { nextTick } from "vue"
import { SEARCH_PAUSE_MS, usePlaceSearch, type PlaceResult } from "./usePlaceSearch"

const place = (name: string): PlaceResult => ({ name, placeId: name, lat: 1, lng: 2 })
const originalFetch = globalThis.$fetch
let calls: { query: { query: string }; reply: (r: PlaceResult[]) => void; fail: () => void }[] = []

async function tick() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}
async function type(search: ReturnType<typeof usePlaceSearch>, text: string) {
  search.query.value = text
  await nextTick()
}
async function typeAndPause(search: ReturnType<typeof usePlaceSearch>, text: string) {
  await type(search, text)
  jest.advanceTimersByTime(SEARCH_PAUSE_MS)
}

beforeEach(() => {
  jest.useFakeTimers()
  calls = []
  Object.assign(globalThis, {
    $fetch: (_url: string, opts: { query: { query: string } }) =>
      new Promise((resolve, reject) => {
        calls.push({ query: opts.query, reply: resolve, fail: () => reject(new Error("x")) })
      }),
  })
})
afterEach(() => {
  jest.useRealTimers()
  Object.assign(globalThis, { $fetch: originalFetch })
})

describe("usePlaceSearch", () => {
  it("waits for a pause, and pays for one search", async () => {
    const search = usePlaceSearch()
    await type(search, "sen")
    await typeAndPause(search, "senso")
    expect(calls.map((c) => c.query.query)).toEqual(["senso"])
    expect(search.status.value).toBe("searching")
    calls[0]!.reply([place("Senso-ji")])
    await tick()
    expect(search.status.value).toBe("done")
    expect(search.results.value.map((p) => p.name)).toEqual(["Senso-ji"])
  })

  it("ignores a reply that arrives after a newer search", async () => {
    const search = usePlaceSearch()
    await typeAndPause(search, "tokyo")
    await typeAndPause(search, "kyoto")
    calls[1]!.reply([place("Kyoto")])
    await tick()
    calls[0]!.reply([place("Tokyo")])
    await tick()
    expect(search.results.value.map((p) => p.name)).toEqual(["Kyoto"])
  })

  it("says a search failed, and can try it again", async () => {
    const search = usePlaceSearch()
    await typeAndPause(search, "senso")
    calls[0]!.fail()
    await tick()
    expect(search.status.value).toBe("failed")
    search.retry()
    calls[1]!.reply([])
    await tick()
    expect(search.status.value).toBe("done")
  })

  it("goes idle for a short query, even with a search under way", async () => {
    const search = usePlaceSearch()
    await typeAndPause(search, "senso")
    await typeAndPause(search, "se")
    calls[0]!.reply([place("Senso-ji")])
    await tick()
    expect(search.status.value).toBe("idle")
    expect(search.results.value).toEqual([])
    expect(calls.length).toBe(1)
  })

  it("asks for places near the trip when it knows where that is", async () => {
    const search = usePlaceSearch(() => ({ lat: 35.7, lng: 139.8 }))
    await typeAndPause(search, "ramen")
    expect(calls[0]!.query).toEqual({ query: "ramen", lat: 35.7, lng: 139.8 })
  })

  it("clears at once with the field, and never claims no match for text it has not searched", async () => {
    const search = usePlaceSearch()
    await typeAndPause(search, "zzz")
    calls[0]!.reply([])
    await tick()
    expect(search.status.value).toBe("done")
    await type(search, "zzz fail")
    expect(search.status.value).toBe("searching")
    await type(search, "")
    expect(search.status.value).toBe("idle")
    expect(search.results.value).toEqual([])
  })
})

import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test"
import { $fetch as importedFetch } from "ofetch"
import { HELD_DELETE_MS, needsHeldFlush, sendHeldFirst, useHeldDelete } from "./useHeldDelete"

const TRIP = "trip-1"
let sent: { url: string; keepalive: boolean }[] = []
let respond: () => Promise<unknown>
const originalFetch = globalThis.$fetch

const events: string[] = []
function hold(activityId: string) {
  return useHeldDelete().hold({
    tripId: TRIP,
    activityId,
    onSent: () => events.push(`sent ${activityId}`),
    onSettled: () => void events.push(`settled ${activityId}`),
    onError: () => void events.push(`error ${activityId}`),
  })
}

async function tick() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

beforeEach(() => {
  jest.useFakeTimers()
  sent = []
  events.length = 0
  respond = () => Promise.resolve({ success: true })
  Object.assign(globalThis, {
    $fetch: (url: string, opts: { method: string; keepalive?: boolean }) => {
      expect(opts.method).toBe("DELETE")
      sent.push({ url, keepalive: opts.keepalive ?? false })
      return respond()
    },
  })
})

afterEach(async () => {
  await useHeldDelete().flush()
  jest.useRealTimers()
  Object.assign(globalThis, { $fetch: originalFetch })
})

describe("useHeldDelete", () => {
  it("hides the stop at once but sends nothing for 8 seconds", async () => {
    const { heldIds } = useHeldDelete()
    hold("a1")
    expect(heldIds.value.has("a1")).toBe(true)
    jest.advanceTimersByTime(8000)
    expect(sent).toEqual([])
    jest.advanceTimersByTime(HELD_DELETE_MS - 8000)
    await tick()
    expect(sent).toEqual([{ url: "/api/trips/trip-1/activities/a1", keepalive: false }])
    expect(events).toEqual(["sent a1", "settled a1"])
    expect(heldIds.value.has("a1")).toBe(true)
  })

  it("waits while the Undo message is being read, and Undo still works after", async () => {
    const { pause, resume, undo } = useHeldDelete()
    hold("p1")
    pause("p1")
    jest.advanceTimersByTime(60_000)
    await tick()
    expect(sent).toEqual([])
    resume("p1")
    expect(undo("p1")).toBe(true)
  })

  it("undo sends nothing and shows the stop again", () => {
    const { undo, heldIds } = useHeldDelete()
    hold("a2")
    expect(undo("a2")).toBe(true)
    jest.advanceTimersByTime(20_000)
    expect(sent).toEqual([])
    expect(heldIds.value.has("a2")).toBe(false)
  })

  it("deleting a second stop sends the first and only the second can be undone", async () => {
    const { undo } = useHeldDelete()
    hold("b1")
    hold("b2")
    await tick()
    expect(sent.map((s) => s.url)).toEqual(["/api/trips/trip-1/activities/b1"])
    expect(undo("b1")).toBe(false)
    expect(undo("b2")).toBe(true)
  })

  it("flushes once however often it is called, and waits for the delete to finish", async () => {
    let finish = () => {}
    respond = () => new Promise((resolve) => (finish = () => resolve(null)))
    const { flush } = useHeldDelete()
    hold("c1")
    let done = 0
    void flush().then(() => done++)
    void flush().then(() => done++)
    await tick()
    expect(sent).toHaveLength(1)
    expect(done).toBe(0)
    finish()
    await tick()
    expect(done).toBe(2)
  })

  it("sends with keepalive when the tab is closing", () => {
    hold("d1")
    void useHeldDelete().flush({ keepalive: true })
    expect(sent[0]!.keepalive).toBe(true)
  })

  it("brings the stop back when the delete fails, without failing the flush", async () => {
    respond = () => Promise.reject(Object.assign(new Error("boom"), { statusCode: 500 }))
    const { flush, heldIds } = useHeldDelete()
    hold("e1")
    await flush()
    expect(heldIds.value.has("e1")).toBe(false)
    expect(events).toEqual(["sent e1", "error e1"])
  })

  it("counts a stop that is already gone as deleted", async () => {
    respond = () => Promise.reject(Object.assign(new Error("gone"), { statusCode: 404 }))
    hold("f1")
    await useHeldDelete().flush()
    expect(events).toEqual(["sent f1", "settled f1"])
  })
})

describe("needsHeldFlush", () => {
  it("flushes before any change to a trip, but not before reads or other APIs", () => {
    expect(needsHeldFlush("/api/trips/t/days/d/reorder", "PUT")).toBe(true)
    expect(needsHeldFlush("/api/trips/t/ai", "post")).toBe(true)
    expect(needsHeldFlush("/api/trips/t", "GET")).toBe(false)
    expect(needsHeldFlush("/api/trips/t", undefined)).toBe(false)
    expect(needsHeldFlush("/api/ai/usage", "POST")).toBe(false)
  })

  it("lets the automatic check run without cutting Undo short", () => {
    expect(needsHeldFlush("/api/trips/t/review", "POST")).toBe(false)
  })

  it("does not make the held delete wait for itself", async () => {
    let own = true
    respond = () => {
      own = needsHeldFlush("/api/trips/trip-1/activities/g1", "DELETE")
      return Promise.resolve(null)
    }
    hold("g1")
    await useHeldDelete().flush()
    expect(own).toBe(false)
    expect(needsHeldFlush("/api/trips/trip-1/activities/g1", "DELETE")).toBe(true)
  })
})

describe("sendHeldFirst", () => {
  const realFetch = globalThis.fetch
  let order: string[] = []

  beforeEach(() => {
    order = []
    respond = async () => {
      order.push("DELETE")
    }
    const network = async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(new URL(String(input), "http://localhost"), init)
      order.push(`${request.method} ${new URL(request.url).pathname}`)
      return Response.json({})
    }
    Object.assign(globalThis, { fetch: sendHeldFirst(network) })
  })

  afterEach(() => {
    Object.assign(globalThis, { fetch: realFetch })
  })

  // Nuxt gives app code its own imported $fetch, so replacing the global one misses it.
  it("sends the delete before a change made with an imported $fetch", async () => {
    hold("h1")
    await importedFetch("/api/trips/trip-1/days/d/notes", { method: "PUT", body: { notes: "x" } })
    expect(order).toEqual(["DELETE", "PUT /api/trips/trip-1/days/d/notes"])
  })

  it("sends the delete before a plain fetch, whatever form its address takes", async () => {
    hold("h2")
    await fetch(new URL("http://localhost/api/trips/trip-1/discuss?a=1"), { method: "POST" })
    expect(order).toEqual(["DELETE", "POST /api/trips/trip-1/discuss"])
  })

  it("leaves the delete waiting when the page only reads", async () => {
    hold("h3")
    await importedFetch("/api/trips/trip-1")
    expect(order).toEqual(["GET /api/trips/trip-1"])
  })
})

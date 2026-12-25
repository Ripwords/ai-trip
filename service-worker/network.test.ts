import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { SAVED_CACHE } from "../shared/utils/saved-copies"
import { SavedCopies, FirstLoads } from "./network"

const site = "https://trip.example"
const bookings = new Request(site + "/api/trips/1/reservations")
const json = (value: string) =>
  new Response(value, { headers: { "content-type": "application/json" } })

class FakeCache {
  entries = new Map<string, Response>()
  async delete(key: Request) {
    return this.entries.delete(key.url)
  }
  async put(key: Request, value: Response) {
    this.entries.set(key.url, value)
  }
  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url))
  }
  async match(key: Request) {
    return this.entries.get(key.url)?.clone()
  }
}

function setup(network: (request: Request) => Promise<Response>) {
  let cache = new FakeCache()
  const storage = {
    async open() {
      return cache
    },
    async delete(name: string) {
      assert.equal(name, SAVED_CACHE)
      cache = new FakeCache()
      return true
    },
  }
  const work: Promise<unknown>[] = []
  const copies = new SavedCopies(storage, network, 5)
  const read = (allowTimeout = true) =>
    copies.read(bookings, allowTimeout ? () => true : undefined, (task) => work.push(task))
  return { storage, copies, read, finish: () => Promise.all(work) }
}

describe("idle copies", () => {
  it("fills missing HTML and tab data with the same queries Nuxt uses, only once", async () => {
    const asked: string[] = []
    const { copies, storage } = setup(async (request) => {
      asked.push(request.url.slice(site.length))
      return request.url.includes("/api/")
        ? json("[]")
        : new Response("<html>", { headers: { "content-type": "text/html" } })
    })
    await (await storage.open()).put(bookings, json("already loaded"))
    await copies.warm(site, "1", "2026-12-25")
    await copies.warm(site, "1", "2026-12-25")
    assert.deepEqual(
      asked.toSorted(),
      [
        "/trips/1",
        "/api/trips/1",
        "/api/trips/1/ideas",
        "/api/trips/1/participants",
        "/api/trips/1/flights",
        "/api/trips/1/checklists",
        "/api/trips/1/members",
        "/api/trips/1/logs?page=1&limit=5",
        "/api/trips/1/expenses?category&payerId&from&to&sort=createdAt&order=desc&limit=50",
        "/api/trips/1/expenses/summary?today=2026-12-25",
      ].toSorted(),
    )
  })

  it("does not bring back parts of a trip refused during the warm-up", async () => {
    const { copies, storage } = setup(async (request) => {
      if (request.url === site + "/api/trips/1") return new Response(null, { status: 403 })
      await Bun.sleep(15)
      return json("private")
    })
    await copies.warm(site, "1", "2026-12-25")
    assert.equal((await storage.open()).entries.size, 0)
  })

  it("refreshes 11-minute-old copies without duplicating an in-flight read", async () => {
    let count = 0
    const { copies, storage, read, finish } = setup(async (request) => {
      if (request.url === bookings.url) count++
      await Bun.sleep(15)
      return json("fresh")
    })
    const old = json("old")
    old.headers.set("date", new Date(Date.now() - 11 * 60_000).toUTCString())
    const cache = await storage.open()
    await cache.put(bookings, old)
    await copies.warm(site, "1", "2026-12-25")
    assert.equal(await (await cache.match(bookings))?.text(), "fresh")
    await cache.delete(bookings)
    await Promise.all([read(false), copies.warm(site, "1", "2026-12-25")])
    await finish()
    assert.equal(count, 2)
  })

  it("cannot repopulate the cache after sign-out while fetching bookings", async () => {
    const delayed = Promise.withResolvers<Response>()
    const started = Promise.withResolvers<void>()
    const { copies, storage } = setup(async (request) => {
      if (request.url !== bookings.url) return json("other")
      started.resolve()
      return delayed.promise
    })
    const background = copies.warm(site, "1", "2026-12-25")
    await started.promise
    await storage.delete(SAVED_CACHE)
    delayed.resolve(json("private"))
    await background
    assert.equal((await storage.open()).entries.size, 0)
  })
})

describe("network first", () => {
  it("uses a copy on a slow first load, then saves the late answer", async () => {
    const delayed = Promise.withResolvers<Response>()
    const { storage, read, finish } = setup(() => delayed.promise)
    const cache = await storage.open()
    await cache.put(bookings, json("old"))
    const result = await read()
    assert.equal(result.saved, true)
    assert.equal(await result.response.text(), "old")
    delayed.resolve(json("new"))
    await finish()
    assert.equal(await (await cache.match(bookings))?.text(), "new")
  })

  it("keeps waiting without a copy and on refetch after a write", async () => {
    for (const allowTimeout of [true, false]) {
      const { storage, read } = setup(async () => {
        await Bun.sleep(20)
        return json("new")
      })
      if (!allowTimeout) await (await storage.open()).put(bookings, json("old"))
      const result = await read(allowTimeout)
      assert.equal(await result.response.text(), "new")
      assert.equal(result.saved, false)
    }
  })

  it("a write disables an already running timer", async () => {
    const loads = new FirstLoads()
    loads.start("tab")
    const { storage, copies } = setup(async () => {
      await Bun.sleep(20)
      return json("live")
    })
    await (await storage.open()).put(bookings, json("old"))
    const reading = copies.read(bookings, loads.first("tab", bookings.url), () => {})
    loads.wrote("tab")
    assert.equal((await reading).saved, false)
  })

  it("a late response cannot overwrite a newer refetch", async () => {
    const delayed = Promise.withResolvers<Response>()
    let first = true
    const { storage, read, finish } = setup(async () => {
      if (!first) return json("updated")
      first = false
      return delayed.promise
    })
    const cache = await storage.open()
    await cache.put(bookings, json("old"))
    await read()
    await read(false)
    delayed.resolve(json("before the write"))
    await finish()
    assert.equal(await (await cache.match(bookings))?.text(), "updated")
  })

  it("a 401 deletes every copy, even with a pending late response", async () => {
    const delayed = Promise.withResolvers<Response>()
    let first = true
    const { storage, read, finish } = setup(async () => {
      if (!first) return new Response(null, { status: 401 })
      first = false
      return delayed.promise
    })
    await (await storage.open()).put(bookings, json("old"))
    await read()
    assert.equal((await read(false)).response.status, 401)
    delayed.resolve(json("private"))
    await finish()
    assert.equal((await storage.open()).entries.size, 0)
  })

  it("limits time only on first reads of a new document, never after a write or worker restart", () => {
    const loads = new FirstLoads()
    assert.equal(loads.first("tab", bookings.url), undefined)
    loads.start("tab")
    assert.equal(loads.first("tab", bookings.url)?.(), true)
    assert.equal(loads.first("tab", bookings.url), undefined)
    loads.wrote("tab")
    assert.equal(loads.first("tab", bookings.url + "/other"), undefined)
  })
})

const edit = new Request(site + "/api/trips/1", { method: "PUT" })
const page = new Request(site + "/trips/1")
const slow = async () => {
  await Bun.sleep(25)
  return json("live")
}

async function slowLoad(copies: SavedCopies, request: Request) {
  const work: Promise<void>[] = []
  const result = await copies.read(
    request,
    () => true,
    (task) => work.push(task),
  )
  await Promise.all(work)
  return result.saved
}

describe("writes on this device", () => {
  it("waits across reloads and worker restarts, but keeps the old page for offline", async () => {
    const { storage, copies } = setup(async () => json("old"))
    await copies.warm(site, "1", "2026-12-25")
    await copies.write(edit)
    const restarted = new SavedCopies(storage, slow, 5)
    const cache = await storage.open()
    assert.equal(await (await cache.match(page))?.text(), "old")
    for (const request of [page, bookings]) {
      assert.equal(await slowLoad(restarted, request), false)
      assert.equal(await slowLoad(restarted, request), true)
    }
  })

  it("does not trust a read begun before or during an edit, even if it finishes last", async () => {
    for (const before of [true, false]) {
      const writing = Promise.withResolvers<Response>()
      const reading = Promise.withResolvers<Response>()
      const started = Promise.withResolvers<void>()
      const writeStarted = Promise.withResolvers<void>()
      const { copies, storage, read, finish } = setup(async (request) => {
        if (request.method === "PUT") {
          writeStarted.resolve()
          return writing.promise
        }
        started.resolve()
        return reading.promise
      })
      const pending = before ? started.promise.then(() => copies.write(edit)) : copies.write(edit)
      if (!before) await writeStarted.promise
      const load = read(false)
      await Promise.all([started.promise, writeStarted.promise])
      writing.resolve(json("ok"))
      await pending
      reading.resolve(json("stale"))
      await Promise.all([load, finish()])
      assert.equal(await slowLoad(new SavedCopies(storage, slow, 5), bookings), false)
    }
  })

  it("blocks other tabs throughout overlapping writes and rewarms recent parts afterwards", async () => {
    const writing = Promise.withResolvers<Response>()
    const started = Promise.withResolvers<void>()
    let value = "old"
    const { copies, storage } = setup(async (request) => {
      if (request === edit) {
        started.resolve()
        return writing.promise
      }
      return json(value)
    })
    await copies.warm(site, "1", "2026-12-25")
    const pending = copies.write(edit)
    await started.promise
    await copies.write(edit.clone())
    assert.equal(await slowLoad(new SavedCopies(storage, slow, 5), page), false)
    writing.resolve(json("ok"))
    await pending
    value = "new"
    await copies.warm(site, "1", "2026-12-25")
    for (const key of [bookings, page])
      assert.equal(await (await (await storage.open()).match(key))?.text(), "new")
  })

  it("updates hidden pages only once per write, including the saved tab", async () => {
    const asked: string[] = []
    const { copies, storage } = setup(async (request) => {
      asked.push(request.url)
      return json("latest")
    })
    const tab = new Request(page.url + "?tab=notes")
    const cache = await storage.open()
    await cache.put(tab, json("old"))
    const hide = () => copies.warm(site, "1", "2026-12-25", true)
    await hide()
    assert.equal(asked.length, 0)
    await copies.write(edit)
    await hide()
    await hide()
    for (const key of [page, tab]) {
      assert.equal(asked.filter((url) => url === key.url).length, 1)
      assert.equal(await (await cache.match(key))?.text(), "latest")
    }
  })

  it("does not trust a copy if the first marker lookup fails but storage recovers", async () => {
    const { storage, read } = setup(slow)
    const cache = await storage.open()
    await cache.put(bookings, json("old"))
    const match = cache.match.bind(cache)
    cache.match = async (key) => {
      cache.match = match
      throw new Error("unavailable: " + key.url)
    }
    assert.equal((await read()).saved, false)
  })

  it("does not trust old copies if storage failed to open for the write", async () => {
    const { storage, copies } = setup(async () => json("ok"))
    await (await storage.open()).put(page, json("old"))
    const open = storage.open
    storage.open = async () => {
      throw new Error("unavailable")
    }
    assert.equal((await copies.write(edit)).status, 200)
    storage.open = open
    assert.equal(await slowLoad(new SavedCopies(storage, slow, 5), page), false)
  })

  it("waits for the network if reading the marker fails", async () => {
    const { storage, read, finish } = setup(slow)
    const cache = await storage.open()
    await cache.put(bookings, json("old"))
    cache.match = async (key) => {
      if (key.url !== bookings.url) throw new Error("unavailable")
      return json("old")
    }
    assert.equal((await read()).saved, false)
    await finish()
  })

  it("does not put a finishing write marker into a new account's cache", async () => {
    const writing = Promise.withResolvers<Response>()
    const started = Promise.withResolvers<void>()
    const { copies, storage } = setup(async () => {
      started.resolve()
      return writing.promise
    })
    const pending = copies.write(edit)
    await started.promise
    await storage.delete(SAVED_CACHE)
    writing.resolve(json("ok"))
    await pending
    assert.equal((await storage.open()).entries.size, 0)
  })
})

describe("changes noted without their request", () => {
  it("stops an older copy from standing in for a slow answer", async () => {
    let slow = false
    const { copies, read, finish } = setup(async () => {
      if (slow) await new Promise((resolve) => setTimeout(resolve, 30))
      return json(slow ? "after" : "before")
    })
    await read()
    await finish()
    await copies.wrote(site + "/api/trips/1/discuss")
    slow = true
    const result = await read()
    assert.equal(result.saved, false)
    assert.equal(await result.response.text(), "after")
  })
})

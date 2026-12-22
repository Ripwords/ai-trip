import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { keep, refused } from "./saved"

const site = "https://trip.example"

/** The parts of the browser's Cache these use, in insertion order like the real one. */
class FakeCache {
  entries = new Map<string, string>()
  async delete(request: Request) {
    return this.entries.delete(request.url)
  }
  async put(request: Request, response: Response) {
    this.entries.set(request.url, await response.text())
  }
  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url))
  }
}

function cacheWith(...paths: string[]) {
  const cache = new FakeCache()
  for (const path of paths) cache.entries.set(site + path, "old")
  return cache
}
const paths = (cache: FakeCache) => [...cache.entries.keys()].map((url) => url.slice(site.length))

describe("saving a copy", () => {
  it("keeps the old copy when the connection drops halfway through the new one", async () => {
    const cache = cacheWith("/api/trips/1")
    const dropped = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("half"))
          controller.error(new Error("connection lost"))
        },
      }),
    )
    await assert.rejects(keep(cache, new Request(`${site}/api/trips/1`), dropped, 5))
    assert.equal(cache.entries.get(`${site}/api/trips/1`), "old")
  })

  it("moves a refreshed copy to the end and drops the oldest over the limit", async () => {
    const cache = cacheWith("/a", "/b", "/c")
    await keep(cache, new Request(`${site}/a`), new Response("new"), 2)
    assert.deepEqual(paths(cache), ["/c", "/a"])
    assert.equal(cache.entries.get(`${site}/a`), "new")
  })
})

describe("a refused request", () => {
  const everything = [
    "/trips/1",
    "/trips/1?tab=map",
    "/api/trips/1",
    "/api/trips/1/expenses?page=2",
    "/trips/12",
    "/api/trips/12",
    "/api/trips",
  ]

  it("forgets all of a trip the person can no longer open", async () => {
    const cache = cacheWith(...everything)
    await refused(cache, new Request(`${site}/api/trips/1`))
    assert.deepEqual(paths(cache), ["/trips/12", "/api/trips/12", "/api/trips"])
  })

  it("forgets only the one part when just that is refused", async () => {
    const cache = cacheWith(...everything)
    await refused(cache, new Request(`${site}/api/trips/1/expenses?page=2`))
    assert.equal(cache.entries.size, everything.length - 1)
    assert.ok(cache.entries.has(`${site}/trips/1`))
  })
})

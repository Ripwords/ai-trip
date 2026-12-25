import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { notificationFrom, ruleFor, sameOriginPath } from "./rules"

const site = "https://trip.example"
const rule = (path: string, over: { method?: string; mode?: string } = {}) =>
  ruleFor({ method: "GET", mode: "cors", url: site + path, ...over }, site)

describe("what the worker does with a request", () => {
  it("keeps hashed build files, which never change", () => {
    assert.equal(rule("/_nuxt/abc.js"), "asset")
    assert.equal(rule("/_fonts/a.woff2"), "asset")
    assert.equal(rule("/api/_nuxt_icon/lucide.json?icons=plane"), "asset")
  })

  it("saves the pages someone needs while travelling", () => {
    for (const path of ["/dashboard", "/flights", "/trips/123", "/trips/123?tab=map"])
      assert.equal(rule(path, { mode: "navigate" }), "saved-page")
    for (const path of ["/", "/settings", "/sign-in", "/shared/x", "/invite/token"])
      assert.equal(rule(path, { mode: "navigate" }), "page")
  })

  it("saves trip and flight data, and nothing about accounts or passports", () => {
    assert.equal(rule("/api/trips"), "saved-data")
    assert.equal(rule("/api/trips/123/reservations"), "saved-data")
    assert.equal(rule("/api/flights"), "saved-data")
    assert.equal(rule("/api/visa/check-all?passport=MY"), "saved-data")
    for (const path of ["/api/auth/get-session", "/api/user/passports", "/api/places/search?q=a"])
      assert.equal(rule(path), "none")
  })

  it("leaves downloads of the API to the browser", () => {
    assert.equal(rule("/api/flights/export", { mode: "navigate" }), "none")
  })

  it("never answers a chat turn, so Cancel still reaches the server", () => {
    assert.equal(rule("/api/trips/123/discuss", { method: "POST" }), "stream")
  })

  it("marks changes, including joining, copying and updating visited countries", () => {
    for (const path of [
      "/api/trips/123",
      "/api/trips/123/days/1/notes",
      "/api/flights/import",
      "/api/invites/token",
      "/api/shared/token/copy",
      "/api/visited-countries",
      "/api/visited-countries/PT",
      "/api/mcp",
    ])
      assert.equal(rule(path, { method: "POST" }), "write", path)
    for (const method of ["PUT", "PATCH", "DELETE"])
      assert.equal(rule("/api/flights/123", { method }), "write")
    for (const path of [
      "/api/trips/123/review",
      "/api/flights/import/preview",
      "/api/auth/sign-out",
    ])
      assert.equal(rule(path, { method: "POST" }), "none")
    assert.equal(rule("/api/trips/123", { method: "HEAD" }), "none")
    assert.equal(rule("/__plantrip-write", { mode: "navigate" }), "page")
    assert.equal(rule("/__plantrip-write"), "none")
  })

  it("never touches another site", () => {
    assert.equal(
      ruleFor({ method: "PUT", mode: "cors", url: "https://other.example/api/trips/1" }, site),
      "none",
    )
    assert.equal(
      ruleFor({ method: "GET", mode: "cors", url: "https://maps.example/_nuxt/a.js" }, site),
      "none",
    )
  })
})

describe("a push message", () => {
  it("is read as it was sent", () => {
    const sent = { title: "Lisbon tomorrow", body: "TP100", url: "/trips/1", tag: "trip:1" }
    assert.deepEqual(notificationFrom(JSON.stringify(sent)), sent)
  })

  it("still shows something when it can't be read, because the browser demands it", () => {
    for (const broken of [undefined, "", "not json", "null", '{"title":5}'])
      assert.equal(notificationFrom(broken).title, "Plantrip")
  })

  it("only opens pages of this app", () => {
    assert.equal(sameOriginPath("/trips/1?tab=map", site), "/trips/1?tab=map")
    assert.equal(sameOriginPath("https://evil.example/x", site), "/dashboard")
    assert.equal(sameOriginPath("//evil.example/x", site), "/dashboard")
  })
})

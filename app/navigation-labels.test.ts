import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

function source(path: string): string {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8")
}

/**
 * "Passport" used to name three different things: the travel-history page, the
 * identity documents under Settings, and the nationality picker on the map.
 * Only the documents keep the word (U11).
 */
describe("passport naming (U11)", () => {
  it("draws both navs from the one list of tabs", () => {
    for (const nav of ["./layouts/app.vue", "./components/Nav/Mobile.vue"]) {
      assert.match(source(nav), /v-for="tab in NAV_TABS"/)
      assert.doesNotMatch(source(nav), /label: "/)
    }
  })

  it("calls the page Travels and its second view History", () => {
    const page = source("./pages/travels.vue")
    assert.match(page, /<h1[^>]*>Travels<\/h1>/)
    assert.match(page, /label: "History"/)
    assert.doesNotMatch(page, /Travel Passport|Your passport is empty/)
  })

  it("does not call the visa selector a passport", () => {
    assert.doesNotMatch(source("./pages/travels.vue"), />\s*Your passport\s*</)
  })
})

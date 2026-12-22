import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { endsClosed, swipeIntent } from "./sheet-swipe"

describe("swiping a sheet", () => {
  it("waits for a real movement, then follows only a downward one", () => {
    assert.equal(swipeIntent(2, 4), "undecided")
    assert.equal(swipeIntent(3, 20), "drag")
    assert.equal(swipeIntent(20, 12), "ignore")
    assert.equal(swipeIntent(0, -20), "ignore")
  })

  it("closes after a long pull or a quick flick, and springs back otherwise", () => {
    assert.equal(endsClosed({ distance: 140, ms: 900, height: 600 }), true)
    assert.equal(endsClosed({ distance: 50, ms: 80, height: 600 }), true)
    assert.equal(endsClosed({ distance: 50, ms: 600, height: 600 }), false)
    assert.equal(endsClosed({ distance: 10, ms: 10, height: 600 }), false)
  })

  it("does not ask for a pull longer than a short sheet allows", () => {
    assert.equal(endsClosed({ distance: 80, ms: 900, height: 200 }), true)
  })
})

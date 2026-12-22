import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"
import { addLayer, closeTopLayer, isTopLayer, removeLayer } from "./back-layers"

describe("Back with something open on top of the page", () => {
  const closed: string[] = []
  const sheet = { close: () => void closed.push("sheet") }
  const confirm = { close: () => void closed.push("confirm") }

  beforeEach(() => {
    closed.length = 0
    removeLayer(sheet)
    removeLayer(confirm)
  })

  it("closes only the one on top, and says it used the press", () => {
    addLayer(sheet)
    addLayer(confirm)
    assert.equal(isTopLayer(confirm), true)
    assert.equal(closeTopLayer(), true)
    assert.deepEqual(closed, ["confirm"])
  })

  it("leaves the press to the page when nothing is open", () => {
    assert.equal(closeTopLayer(), false)
  })
})

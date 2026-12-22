import { describe, expect, it } from "bun:test"
import { innerLayerHasEscape } from "./escape-layer"

const inside = (selector: string | null) => ({
  closest: (s: string) => (s === selector ? {} : null),
})

describe("innerLayerHasEscape", () => {
  it("leaves Escape to an open list inside the dialog", () => {
    expect(innerLayerHasEscape(inside("[data-escape-layer]"))).toBe(true)
  })

  it("lets the dialog close from anywhere else", () => {
    expect(innerLayerHasEscape(inside(null))).toBe(false)
    expect(innerLayerHasEscape(null)).toBe(false)
    expect(innerLayerHasEscape({})).toBe(false)
  })
})

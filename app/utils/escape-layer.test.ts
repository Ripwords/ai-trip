import { describe, expect, it } from "bun:test"
import { innerLayerHasEscape, isTopDialog, popDialog, pushDialog } from "./escape-layer"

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

describe("stacked dialogs", () => {
  it("gives the keyboard to the one opened last, then back to the one under it", () => {
    const panel = Symbol("panel")
    const sheet = Symbol("sheet")
    pushDialog(panel)
    pushDialog(sheet)
    expect([isTopDialog(panel), isTopDialog(sheet)]).toEqual([false, true])
    popDialog(sheet)
    expect(isTopDialog(panel)).toBe(true)
    popDialog(panel)
  })

  it("copes with the lower one closing first", () => {
    const panel = Symbol("panel")
    const sheet = Symbol("sheet")
    pushDialog(panel)
    pushDialog(sheet)
    popDialog(panel)
    expect(isTopDialog(sheet)).toBe(true)
    popDialog(sheet)
  })
})

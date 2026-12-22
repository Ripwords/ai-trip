import { describe, expect, it } from "bun:test"
import { opensUpward } from "./opens-upward"

describe("opensUpward", () => {
  const phone = { opener: { top: 505, bottom: 549 }, panelHeight: 186, top: 72, bottom: 675 }

  it("opens downward while the whole menu fits below", () => {
    expect(opensUpward({ ...phone, opener: { top: 240, bottom: 284 } })).toBe(false)
  })

  it("opens upward when the bottom bar would cover it", () => {
    expect(opensUpward(phone)).toBe(true)
  })

  it("stays downward when it fits neither way, so the page can scroll to it", () => {
    expect(opensUpward({ ...phone, opener: { top: 200, bottom: 244 }, bottom: 400 })).toBe(false)
  })
})

import { describe, expect, it } from "bun:test"
import { timesOutOfOrder } from "./times-out-of-order"

const stops = (...times: (string | null)[]) => times.map((suggestedTime) => ({ suggestedTime }))

describe("timesOutOfOrder", () => {
  it("is false while times still run forwards, ignoring untimed stops", () => {
    expect(timesOutOfOrder(stops("09:00", null, "11:00", "11:00"))).toBe(false)
    expect(timesOutOfOrder(stops(null, "09:00"))).toBe(false)
    expect(timesOutOfOrder([])).toBe(false)
  })
  it("is true once a later stop starts earlier, even across an untimed one", () => {
    expect(timesOutOfOrder(stops("11:00", null, "9:00"))).toBe(true)
  })
})

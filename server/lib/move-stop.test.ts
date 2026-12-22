import { describe, expect, it } from "bun:test"
import { planMove, positionByTime } from "./move-stop"

const s = (id: string, suggestedTime: string | null = null) => ({ id, suggestedTime })

describe("positionByTime", () => {
  const day = [s("a", "09:00"), s("b"), s("c", "14:00")]
  it("puts a timed stop before the first later one", () => {
    expect(positionByTime(day, "8:30")).toBe(0)
    expect(positionByTime(day, "10:00")).toBe(2)
    expect(positionByTime(day, "14:00")).toBe(3)
  })
  it("puts an untimed or unreadable time last", () => {
    expect(positionByTime(day, null)).toBe(3)
    expect(positionByTime(day, "after lunch")).toBe(3)
  })
})

describe("planMove", () => {
  it("takes the stop out of one day and slots it into the other", () => {
    expect(
      planMove([s("x"), s("m", "10:00"), s("y")], [s("a", "09:00"), s("c", "14:00")], "m"),
    ).toEqual({ fromIndex: 1, fromOrder: ["x", "y"], toOrder: ["a", "m", "c"] })
  })
  it("honours an index, clamped to the day", () => {
    const from = [s("m", "10:00")]
    expect(planMove(from, [s("a"), s("b")], "m", 0).toOrder).toEqual(["m", "a", "b"])
    expect(planMove(from, [s("a"), s("b")], "m", 99).toOrder).toEqual(["a", "b", "m"])
  })
  it("moving there and back restores the order", () => {
    const day = [s("a", "12:00"), s("m", "10:00"), s("b", "09:00")]
    const out = planMove(day, [], "m")
    const back = planMove([s("m", "10:00")], [day[0]!, day[2]!], "m", out.fromIndex)
    expect(back.toOrder).toEqual(["a", "m", "b"])
  })
})

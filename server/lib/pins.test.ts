import { describe, expect, it } from "bun:test"
import { assertUnpinned, pinnedMessage } from "./pins"
import { computeSchedule } from "../utils/schedule"

;(globalThis as { createError?: unknown }).createError = (input: { message?: string }) =>
  Object.assign(new Error(input.message ?? ""), input)

const stops = [
  { id: "a", name: "Skytree", locked: true },
  { id: "b", name: "Ueno Park", locked: false },
  { id: "c", name: "Afuri", locked: true },
]

describe("pins", () => {
  it("names the pinned stop and says what to do", () => {
    expect(pinnedMessage(["Skytree"])).toBe("Skytree is pinned. Unpin it to make this change.")
    expect(pinnedMessage(["Skytree", "Afuri"])).toBe(
      "Skytree and Afuri are pinned. Unpin them to make this change.",
    )
  })

  it("refuses only when a pinned stop is touched", () => {
    expect(() => assertUnpinned(stops, ["b"])).not.toThrow()
    expect(() => assertUnpinned(stops, ["b", "a"])).toThrow(
      "Skytree is pinned. Unpin it to make this change.",
    )
  })
})

describe("scheduling around a pinned stop", () => {
  const stop = (id: string, fixedMinutes: number | null = null) => ({
    id,
    name: id,
    estimatedDurationMinutes: 60,
    fixedMinutes,
  })

  it("keeps the pinned time and fits the others before and after it", () => {
    const day = computeSchedule({
      activities: [stop("a"), stop("b"), stop("pin", 10 * 60 + 30), stop("c")],
    })
    expect(day.map((s) => [s.id, s.suggestedTime, s.sortOrder])).toEqual([
      ["a", "09:00", 0],
      ["pin", "10:30", 1],
      ["b", "11:45", 2],
      ["c", "13:00", 3],
    ])
  })
})

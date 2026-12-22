import { describe, expect, it } from "bun:test"
import type { Proposal } from "#shared/utils/discuss-sse"
import type { DraftMessage } from "#shared/utils/day-drafts"
import { clearWarning } from "./clear-warning"

const card = (id: string, dayId = "d1", draft = false): Proposal => ({
  id,
  dayId,
  kind: "add-activities",
  summary: "",
  payload: { activities: [] },
  ...(draft ? { draft: true } : {}),
})

describe("clearWarning", () => {
  it("counts a draft nobody has answered, even with no state recorded", () => {
    expect(clearWarning([{ id: "m", proposals: [card("a", "d1", true)] }])).toBe(
      "The suggested stops waiting on 1 day will be lost.",
    )
  })

  it("says how many days lose their drafts, and that other cards go too", () => {
    const messages: DraftMessage[] = [
      { id: "m1", proposals: [card("a", "d1", true)] },
      { id: "m2", proposals: [card("b", "d2", true), card("c")] },
    ]
    expect(clearWarning(messages)).toBe(
      "The suggested stops waiting on 2 days, and other suggestions you haven't applied, will be lost.",
    )
  })

  it("counts a freshly streamed card that has no state yet", () => {
    expect(clearWarning([{ id: "m", proposals: [card("a")] }])).toBe(
      "Suggestions you haven't applied will be lost.",
    )
  })

  it("stays quiet when every card is answered or out of date", () => {
    const messages: DraftMessage[] = [
      { id: "m1", proposals: [card("a", "d1", true)], proposalStates: { a: "applied" } },
      { id: "m2", proposals: [card("b")], proposalStates: { b: "dismissed" } },
      { id: "m3", proposals: [card("c")], proposalSuperseded: { c: true } },
      { id: "m4" },
    ]
    expect(clearWarning(messages)).toBeNull()
  })
})

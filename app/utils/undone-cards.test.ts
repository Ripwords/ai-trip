import { describe, expect, it } from "bun:test"
import { latestDrafts, type DraftMessage } from "#shared/utils/day-drafts"
import type { Proposal } from "#shared/utils/discuss-sse"
import { withCardUndone } from "./undone-cards"

const card = (id: string, draft = false): Proposal => ({
  id,
  dayId: "d1",
  kind: "add-activities",
  summary: "",
  payload: { activities: [] },
  ...(draft ? { draft: true } : {}),
})
const applied = (proposal: Proposal): DraftCards => ({
  id: "m",
  proposals: [proposal],
  proposalStates: { [proposal.id]: "applied" as const },
  proposalUndoable: { [proposal.id]: true },
})

type DraftCards = DraftMessage & Parameters<typeof withCardUndone>[0]

describe("withCardUndone", () => {
  it("offers a draft on its day again", () => {
    const message = withCardUndone(applied(card("a", true)), "a", "waiting")
    expect(message.proposalStates).toEqual({ a: "pending" })
    expect(message.proposalUndoable?.a).toBe(false)
    expect(latestDrafts([message]).get("d1")?.proposal.id).toBe("a")
  })

  it("says any other card was undone, and keeps it answered", () => {
    const message = withCardUndone(applied(card("a")), "a", "undone")
    expect(message.proposalStates).toEqual({ a: "applied" })
    expect(message.proposalUndone).toEqual({ a: true })
  })
})

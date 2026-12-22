import type { Proposal } from "../../shared/utils/discuss-sse"
import { latestDrafts } from "../../shared/utils/day-drafts"
import type { ChatHistoryMessage } from "./trip-chat"

type DraftedPayload = { activities: { name: string; type?: string }[] }

function stopsOf(proposal: Proposal): { name: string; type: string }[] {
  if (proposal.kind !== "add-activities") return []
  const { activities }: DraftedPayload = proposal.payload
  return activities.map((a) => ({ name: a.name, type: a.type ?? "attraction" }))
}

/** Stops waiting as drafts on every other day. */
export function draftedStops(
  rows: Pick<ChatHistoryMessage, "id" | "proposals" | "proposalStates">[],
  exceptDayId: string,
): { name: string; type: string }[] {
  const drafts = latestDrafts(
    rows.map((row) => {
      const states = Object.entries(row.proposalStates)
      return {
        id: row.id,
        proposals: row.proposals,
        proposalStates: Object.fromEntries(states.map(([id, s]) => [id, s.state])),
        proposalSuperseded: Object.fromEntries(states.map(([id, s]) => [id, s.superseded])),
      }
    }),
  )
  return [...drafts]
    .filter(([dayId]) => dayId !== exceptDayId)
    .flatMap(([, { proposal }]) => stopsOf(proposal))
}

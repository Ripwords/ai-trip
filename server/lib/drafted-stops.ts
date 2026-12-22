import type { Proposal } from "../../shared/utils/discuss-sse"
import { latestDrafts } from "../../shared/utils/day-drafts"
import type { ChatHistoryMessage } from "./trip-chat"

type DraftedPayload = { activities: { name: string; type?: string; placeId?: string | null }[] }

type DraftedStop = { name: string; type: string; placeId?: string | null }

function stopsOf(proposal: Proposal): DraftedStop[] {
  if (proposal.kind !== "add-activities") return []
  const { activities }: DraftedPayload = proposal.payload
  return activities.map((a) => ({ name: a.name, type: a.type ?? "attraction", placeId: a.placeId }))
}

type DraftRow = Pick<ChatHistoryMessage, "id" | "proposals" | "proposalStates">

function waitingDrafts(rows: DraftRow[]) {
  return latestDrafts(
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
}

/** Stops waiting as drafts on every other day. */
export function draftedStops(rows: DraftRow[], exceptDayId: string): DraftedStop[] {
  return [...waitingDrafts(rows)]
    .filter(([dayId]) => dayId !== exceptDayId)
    .flatMap(([, { proposal }]) => stopsOf(proposal))
}

/** Names of the stops waiting on each day that has a draft. */
export function draftedDayStops(rows: DraftRow[]): Map<string, string[]> {
  return new Map(
    [...waitingDrafts(rows)].map(([dayId, { proposal }]) => [
      dayId,
      stopsOf(proposal).map((stop) => stop.name),
    ]),
  )
}

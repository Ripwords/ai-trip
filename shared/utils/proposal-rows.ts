import type { Proposal } from "./discuss-sse"

/** The rows a traveler can tick one by one. Empty when the change only works whole. */
export function proposalRowKeys(proposal: Proposal): string[] {
  switch (proposal.kind) {
    case "add-activities":
      return proposal.payload.activities.map((_, i) => String(i))
    case "remove-activities":
      return proposal.payload.activityIds
    case "reschedule":
      return proposal.payload.updates.map((u) => u.activityId)
    case "reorder-activities":
    case "optimize-route":
    case "set-accommodation":
    case "swap-activity":
    case "move-activity":
    case "remember":
      return []
  }
}

/** The proposal with only its ticked rows. Null when none of them are left. */
export function trimProposal<P extends Proposal>(proposal: P, keep: readonly string[]): P | null
export function trimProposal(proposal: Proposal, keep: readonly string[]): Proposal | null {
  const kept = new Set(keep)
  switch (proposal.kind) {
    case "add-activities": {
      const activities = proposal.payload.activities.filter((_, i) => kept.has(String(i)))
      return activities.length ? { ...proposal, payload: { activities } } : null
    }
    case "remove-activities": {
      const activityIds = proposal.payload.activityIds.filter((id) => kept.has(id))
      return activityIds.length ? { ...proposal, payload: { activityIds } } : null
    }
    case "reschedule": {
      const updates = proposal.payload.updates.filter((u) => kept.has(u.activityId))
      return updates.length ? { ...proposal, payload: { updates } } : null
    }
    default:
      return proposal
  }
}

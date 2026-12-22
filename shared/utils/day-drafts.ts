import type { Proposal } from "./discuss-sse"

export interface DraftMessage {
  id: string
  proposals?: Proposal[]
  proposalStates?: Record<string, string>
  proposalSuperseded?: Record<string, boolean>
}

export type DayDraft = { proposal: Proposal; messageId: string }

/** The newest draft for each day, while it is still waiting for an answer. */
export function latestDrafts(messages: readonly DraftMessage[]): Map<string, DayDraft> {
  const newest = new Map<string, { draft: DayDraft; open: boolean }>()
  for (const message of messages) {
    for (const proposal of message.proposals ?? []) {
      if (!proposal.draft) continue
      const state = message.proposalStates?.[proposal.id] ?? "pending"
      newest.set(proposal.dayId, {
        draft: { proposal, messageId: message.id },
        open:
          (state === "pending" || state === "applying") &&
          message.proposalSuperseded?.[proposal.id] !== true,
      })
    }
  }
  return new Map([...newest].flatMap(([dayId, { draft, open }]) => (open ? [[dayId, draft]] : [])))
}

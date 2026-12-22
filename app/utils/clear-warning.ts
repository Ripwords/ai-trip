import { latestDrafts, type DraftMessage } from "#shared/utils/day-drafts"

/** What clearing the chat would throw away, or null when nothing is waiting. */
export function clearWarning(messages: readonly DraftMessage[]): string | null {
  const days = latestDrafts(messages).size
  const cards = messages.some((m) =>
    (m.proposals ?? []).some(
      (p) =>
        !p.draft &&
        (m.proposalStates?.[p.id] ?? "pending") === "pending" &&
        m.proposalSuperseded?.[p.id] !== true,
    ),
  )
  const drafts = `The suggested stops waiting on ${days} day${days === 1 ? "" : "s"}`
  if (days > 0 && cards) {
    return `${drafts}, and other suggestions you haven't applied, will be lost.`
  }
  if (days > 0) return `${drafts} will be lost.`
  return cards ? "Suggestions you haven't applied will be lost." : null
}

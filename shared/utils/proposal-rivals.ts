import type { Proposal } from "./discuss-sse"

export function stopsTouched(p: Proposal): string[] {
  switch (p.kind) {
    case "remove-activities":
      return p.payload.activityIds
    case "reschedule":
      return p.payload.updates.map((u) => u.activityId)
    case "reorder-activities":
      return p.payload.orderedActivityIds
    case "optimize-route":
      return p.payload.orderedActivityIds ?? p.payload.orderedActivities?.map((a) => a.id) ?? []
    case "swap-activity":
    case "move-activity":
      return [p.payload.activityId]
    case "add-activities":
    case "set-accommodation":
    case "remember":
      return []
  }
}

function hoursAdded(p: Proposal): string[] {
  if (p.kind !== "add-activities") return []
  return p.payload.activities.flatMap((a) => a.suggestedTime?.slice(0, 2) ?? [])
}

/** Whether two cards answer the same question, so only one of them should stay open. */
export function rivalOf(a: Proposal, b: Proposal): boolean {
  if (a.dayId !== b.dayId || a.kind === "remember" || b.kind === "remember") return false
  // A draft fits itself around the day when it is added, so only a newer draft replaces it.
  if (a.draft || b.draft) return a.draft === b.draft
  if (a.kind === "set-accommodation" && b.kind === "set-accommodation") return true
  const stops = new Set(stopsTouched(a))
  const hours = new Set(hoursAdded(a))
  return stopsTouched(b).some((id) => stops.has(id)) || hoursAdded(b).some((h) => hours.has(h))
}

/**
 * Open cards that a later reply has offered an alternative to. Worked out each
 * time rather than stored, so dismissing the newer card brings the older back.
 */
export function replacedCards<M extends { proposals?: Proposal[] }>(
  messages: readonly M[],
  stateOf: (message: M, proposalId: string) => string,
): Set<string> {
  const replaced = new Set<string>()
  const newer: Proposal[] = []
  for (const message of messages.toReversed()) {
    const cards = message.proposals ?? []
    for (const card of cards) {
      if (stateOf(message, card.id) === "pending" && newer.some((n) => rivalOf(card, n))) {
        replaced.add(card.id)
      }
    }
    newer.push(...cards.filter((c) => stateOf(message, c.id) !== "dismissed"))
  }
  return replaced
}

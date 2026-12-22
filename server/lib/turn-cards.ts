import type { Proposal } from "./proposals"
import { stopsTouched } from "../../shared/utils/proposal-rivals"

export type CardResult = { ok: true; status: string } | { ok: false; error: string }

export const CARD_WAITING =
  "Shown to the traveler as a suggestion they can apply or dismiss. The plan has NOT changed, so never write that it has."

const replacementKey = (p: Proposal) =>
  p.kind === "swap-activity" ? (p.payload.activity.placeId ?? p.payload.activity.name) : null

/**
 * Add a card to this reply's cards. One stop belongs to one card, or applying
 * the first would make the next one wrong. Sending the same kind of card again
 * corrects the first; two different replacements for a stop are a real choice.
 */
export function addTurnCard(cards: Proposal[], card: Proposal): CardResult {
  const touched = new Set(stopsTouched(card))
  const outdated: Proposal[] = []
  for (const other of cards) {
    const shared = stopsTouched(other).find((id) => touched.has(id))
    if (!shared) continue
    if (other.kind === card.kind) {
      if (replacementKey(other) === replacementKey(card)) outdated.push(other)
      continue
    }
    if (other.kind === "reorder-activities" && card.kind === "reschedule") {
      outdated.push(other)
      continue
    }
    const name = other.activityNames?.[shared] ?? card.activityNames?.[shared] ?? "That stop"
    return {
      ok: false,
      error:
        other.kind === "reschedule" && card.kind === "reorder-activities"
          ? "New times already decide the order of the day, so no reorder card is needed."
          : `"${name}" is already on another card in this reply, and a stop can be on only one. Leave it out of this card, or keep the first card and skip this one.`,
    }
  }
  for (const old of outdated) cards.splice(cards.indexOf(old), 1)
  cards.push(card)
  return {
    ok: true,
    status: outdated.length
      ? `${CARD_WAITING} It replaced your earlier card for the same stops.`
      : CARD_WAITING,
  }
}

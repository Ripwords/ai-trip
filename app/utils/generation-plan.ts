/**
 * The words and arithmetic behind Generate: what the outline costs, what the
 * ticked days cost, and how a round of drafting ended.
 *
 * A fresh outline costs 1 credit and each day 1 more. The outline is stored on
 * the run, so coming back to it is free.
 */

/**
 * - `buy`: ask before spending a credit on the outline
 * - `reuse`: the trip already has a paid outline
 * - `skip`: too few credits for the outline and every day, so spend them on days
 */
export type OutlineOffer = "nothing" | "no-credits" | "buy" | "reuse" | "skip"

export function outlineOffer(
  emptyDays: number,
  creditsLeft: number | undefined,
  outlinePaid: boolean,
): OutlineOffer {
  if (emptyDays === 0) return "nothing"
  if (creditsLeft === 0) return "no-credits"
  if (outlinePaid) return "reuse"
  return creditsLeft === undefined || creditsLeft > emptyDays ? "buy" : "skip"
}

const credits = (n: number) => `${n} AI credit${n === 1 ? "" : "s"}`
const dayCount = (n: number) => `${n} day${n === 1 ? "" : "s"}`

export function draftCost(
  tickedDays: number,
  creditsLeft: number | undefined,
): { text: string; affordable: boolean } {
  if (tickedDays === 0) return { text: "Tick the days to draft.", affordable: false }
  if (creditsLeft === undefined) return { text: `Uses ${credits(tickedDays)}.`, affordable: true }
  if (tickedDays > creditsLeft) {
    return {
      text: `You have ${credits(creditsLeft)} left. Untick ${dayCount(tickedDays - creditsLeft)}.`,
      affordable: false,
    }
  }
  return { text: `Uses ${tickedDays} of your ${credits(creditsLeft)}.`, affordable: true }
}

export type DayResult = "drafted" | "nothing-fits" | "failed" | "bad-theme" | "busy" | "already"
export type DayOutcome = { dayId: string; dayNumber: number; result: DayResult }
export type EarlyStop = "cancelled" | "out-of-credits"

/** "Day 3", "Days 1 and 2", "Days 1, 2 and 3". */
export function dayList(numbers: number[]): string {
  if (numbers.length === 1) return `Day ${numbers[0]}`
  return `Days ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`
}

const PROBLEMS: [DayResult, (days: string, many: boolean) => string][] = [
  ["failed", (days) => `${days} couldn't be drafted.`],
  [
    "bad-theme",
    (days, many) =>
      many
        ? `The themes for ${days} couldn't be used. Reword them and try again.`
        : `The theme for ${days} couldn't be used. Reword it and try again.`,
  ],
  ["nothing-fits", (days) => `Nothing new fits ${days}.`],
  ["busy", (days, many) => `${days} ${many ? "are" : "is"} being drafted somewhere else.`],
  [
    "already",
    (days, many) =>
      `${days} already had ${many ? "drafts" : "a draft"}. Reload the page to see ${many ? "them" : "it"}.`,
  ],
]

export function draftedText(outcomes: DayOutcome[], stop: EarlyStop | null): string {
  const daysWith = (result: DayResult) =>
    outcomes.filter((o) => o.result === result).map((o) => o.dayNumber)
  const drafted = daysWith("drafted").length
  const lines = [`${drafted === 0 ? "No days" : dayCount(drafted)} drafted.`]
  if (stop === "cancelled") lines.unshift("Stopped.")
  for (const [result, text] of PROBLEMS) {
    const days = daysWith(result)
    if (days.length > 0) lines.push(text(dayList(days), days.length > 1))
  }
  if (stop === "out-of-credits") lines.push("You're out of AI credits until next month.")
  if (lines.length === 1 && drafted > 0) {
    lines.push(`Look ${drafted === 1 ? "it" : "them"} over, then keep what you like.`)
  }
  return lines.join(" ")
}

/** What "Keep all" did. A day that didn't save keeps its draft, so say so. */
export function keptText(result: {
  kept: number[]
  failed: number[]
  /** Places the map couldn't find in days that were added. */
  unlocated: number
  errors: string[]
}): string {
  const { kept, failed, unlocated, errors } = result
  const parts: string[] = []
  if (kept.length > 0) parts.push(`${dayList(kept)} added to your plan.`)
  if (failed.length > 0) {
    const drafts = failed.length === 1 ? "its draft is" : "their drafts are"
    parts.push(`${dayList(failed)} didn't save, so ${drafts} still there.`, ...new Set(errors))
  }
  if (unlocated > 0) {
    parts.push(`${unlocated} ${unlocated === 1 ? "place" : "places"} couldn't be located.`)
  }
  return parts.join(" ")
}

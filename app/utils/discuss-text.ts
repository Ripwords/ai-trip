import { humanMessage } from "./human-message"
import { isOutOfCredits, rateLimitWaitMs } from "./rate-limit"

/** What to tell the traveler when the planner turned a message away. */
export function discussErrorText(
  status: number,
  headers: Headers,
  body: { message?: string; data?: unknown } | null,
  now = Date.now(),
): string {
  if (status === 429 && !isOutOfCredits({ data: body })) {
    const seconds = Math.ceil(rateLimitWaitMs({ response: { headers } }, now) / 1000)
    return `You're sending messages quickly. Try again in ${seconds} second${seconds === 1 ? "" : "s"}.`
  }
  return humanMessage(
    status >= 500 ? null : body?.message,
    "The planner isn't available right now. Please try again.",
  )
}

/** A finished reply as a screen reader should say it: plain words, once. */
export function replyAnnouncement(message: { content: string; proposals?: unknown[] }): string {
  const words = message.content
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:#{1,6}|[-*+>])\s+/gm, "")
    .replace(/[*_`~]{1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim()
  const count = message.proposals?.length ?? 0
  const cards = count > 0 ? `${count} suggestion${count === 1 ? "" : "s"} to review.` : ""
  return [words, cards].filter(Boolean).join(" ")
}

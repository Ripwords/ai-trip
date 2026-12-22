import { detectInjection, sanitizePromptInput } from "../utils/sanitize"

export const DISCUSS_HISTORY_LIMIT = 20
export const DISCUSS_MESSAGE_MAX_CHARS = 4000

export interface DiscussTurn {
  role: "user" | "assistant"
  content: string
}

/** Only the server says what became of a card, so that line is removed from anything sent in. */
const withoutCardLines = (text: string) => text.replace(/\[card:[^\]\n]*\]?/gi, "").trim()

/**
 * Turns the chat the client sent into what the model may see.
 *
 * Only the new message can fail the request. An older message that is blocked
 * or too long is dropped or shortened: rejecting for it would break every later
 * turn, because the same history is sent each time.
 */
export function prepareDiscussHistory(
  messages: DiscussTurn[],
): { ok: true; messages: DiscussTurn[] } | { ok: false } {
  const latestIndex = messages.findLastIndex((m) => m.role === "user")
  const latest = sanitizePromptInput(withoutCardLines(messages[latestIndex]?.content ?? ""))
  if (!latest) return { ok: false }

  const older: DiscussTurn[] = []
  let questionDropped = false
  for (const { role, content: sent } of messages.slice(0, latestIndex)) {
    const content = withoutCardLines(sent)
    if (role === "user") {
      const clean = sanitizePromptInput(content)
      questionDropped = !clean
      if (clean) older.push({ role, content: clean })
    } else if (content && !questionDropped && !detectInjection(content)) {
      older.push({ role, content: content.slice(0, DISCUSS_MESSAGE_MAX_CHARS) })
    }
  }

  const recent = older.slice(-(DISCUSS_HISTORY_LIMIT - 1))
  const start = recent.findIndex((m) => m.role === "user")
  return {
    ok: true,
    messages: [...(start < 0 ? [] : recent.slice(start)), { role: "user", content: latest }],
  }
}

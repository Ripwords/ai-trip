import { computed, getCurrentScope, onScopeDispose, ref } from "vue"
import type {
  GenerationRunStartResponse,
  GenerationRunStateResponse,
} from "#shared/utils/generation-run-contract"
import type { Proposal } from "#shared/utils/discuss-sse"
import {
  draftedText,
  outlineOffer,
  type DayOutcome,
  type DayResult,
  type EarlyStop,
  type OutlineOffer,
} from "../utils/generation-plan"
import { isOutOfCredits, rateLimitWaitMs } from "../utils/rate-limit"
import { buildDayPromptFromOutline, type OutlineDayEntry } from "../utils/outline-prompt"

const GENERIC_PROMPT = "Plan this day with a good mix of activities, food, and sightseeing"
const NO_OUTLINE_NOTICE =
  "Couldn't plan the trip as a whole, so the days have no themes yet. Type your own, or leave them blank."

const MAX_WAITS_PER_DAY = 2
const WAIT_STEP_MS = 500

function statusOf(e: unknown): number | undefined {
  if (typeof e === "object" && e !== null && "statusCode" in e) {
    return typeof e.statusCode === "number" ? e.statusCode : undefined
  }
  return undefined
}

export interface ArrivedDraft {
  proposal: Proposal
  messageId: string
  message: string
}

export interface DayDraftResponse {
  message: string
  proposal: Proposal | null
  messageId: string | null
  skipped?: boolean
}

export interface OutlineRow {
  dayId: string
  dayNumber: number
  theme: string
  ticked: boolean
  /** What the AI planned. Used only while `theme` is still the AI's own. */
  entry: OutlineDayEntry | null
}

/** `gone`: the draft was already added or discarded, so there is nothing to keep. */
export type KeepResult = "kept" | "failed" | "gone"

export function useGenerateFullItinerary(
  tripId: string,
  options: {
    onDraft: (draft: ArrivedDraft) => void
    keepDraft: (dayId: string) => Promise<KeepResult>
    wait?: (ms: number) => Promise<void>
  },
) {
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)))
  const phase = ref<"idle" | "outline" | "drafting" | "done">("idle")
  const sheetOpen = ref(false)
  const loading = ref(false)
  const offer = ref<OutlineOffer>("buy")
  const errorMessage = ref("")
  const noticeMessage = ref("")
  const creditsRemaining = ref<number | undefined>(undefined)
  const rows = ref<OutlineRow[]>([])

  const targets = ref<OutlineRow[]>([])
  const currentIndex = ref(0)
  const cancelling = ref(false)
  /** Waiting for the server's burst limit, with nothing being drafted. */
  const pausing = ref(false)
  const stop = ref<EarlyStop | null>(null)
  const outcomes = ref<DayOutcome[]>([])

  let runId = ""
  let avoidRepeats: string[] = []
  let retrying = false

  const doneText = computed(() => draftedText(outcomes.value, stop.value))
  const retryable = computed(() => {
    const ids = new Set(
      outcomes.value
        .filter((o) => o.result === "failed" || o.result === "bad-theme")
        .map((o) => o.dayId),
    )
    return rows.value.filter((row) => ids.has(row.dayId))
  })
  const canRetry = computed(() => stop.value !== "out-of-credits" && retryable.value.length > 0)

  /** A free look first, so the price is known before anything is bought. */
  async function open(emptyDayIds: string[]): Promise<void> {
    if (phase.value === "drafting") return
    sheetOpen.value = true
    if (loading.value) return
    retrying = false
    errorMessage.value = ""
    noticeMessage.value = ""
    phase.value = "idle"
    loading.value = true
    let outlinePaid = false
    try {
      const state = await $fetch<GenerationRunStateResponse>(`/api/trips/${tripId}/generation-run`)
      creditsRemaining.value = state.aiUsage.remaining
      outlinePaid = (state.run?.remaining.length ?? 0) > 0
    } catch {
      // The look is only for the price; starting still works without it.
    } finally {
      loading.value = false
    }
    offer.value = outlineOffer(emptyDayIds.length, creditsRemaining.value, outlinePaid)
    if (offer.value === "reuse" || offer.value === "skip") await start()
  }

  function close(): void {
    sheetOpen.value = false
    if (phase.value === "outline" || phase.value === "idle") {
      phase.value = outcomes.value.length > 0 ? "done" : "idle"
    }
  }

  /** Get the outline: bought, reused or left out, as `offer` says. */
  async function start(): Promise<void> {
    if (loading.value) return
    loading.value = true
    errorMessage.value = ""
    noticeMessage.value = ""
    try {
      const started = await $fetch<GenerationRunStartResponse>(
        `/api/trips/${tripId}/generation-run`,
        { method: "POST", body: { skipOutline: offer.value === "skip" } },
      )
      rows.value = buildRows(started)
      runId = started.runId
      avoidRepeats = started.outline?.avoidRepeats ?? []
      creditsRemaining.value = started.aiUsage.remaining
      if (offer.value === "buy" && !started.outline) noticeMessage.value = NO_OUTLINE_NOTICE
      offer.value = "reuse"
      if (sheetOpen.value) phase.value = "outline"
    } catch (e) {
      if (isOutOfCredits(e)) offer.value = "no-credits"
      else if (statusOf(e) === 429)
        errorMessage.value = "Too many tries at once. Wait a minute, then try again."
      else errorMessage.value = "Couldn't write the outline. Try again."
    } finally {
      loading.value = false
    }
  }

  function buildRows(started: GenerationRunStartResponse): OutlineRow[] {
    const entries = new Map((started.outline?.days ?? []).map((day) => [day.dayId, day]))
    const sameOutline = started.runId === runId
    const before = new Map(sameOutline ? rows.value.map((row) => [row.dayId, row]) : [])
    return started.remaining.map(({ dayId, dayNumber }, i) => {
      const entry = entries.get(dayId) ?? null
      const edited = before.get(dayId)
      return {
        dayId,
        dayNumber,
        entry,
        theme: edited?.theme ?? entry?.theme ?? "",
        ticked: edited?.ticked ?? i < started.aiUsage.remaining,
      }
    })
  }

  function promptFor(row: OutlineRow): string {
    const theme = row.theme.trim()
    if (!theme) return GENERIC_PROMPT
    if (row.entry && theme === row.entry.theme.trim()) {
      return buildDayPromptFromOutline(row.entry, avoidRepeats)
    }
    const { dayId, dayNumber } = row
    // The AI's area, stops and guidance belonged to the theme the user replaced.
    return buildDayPromptFromOutline(
      { dayId, dayNumber, theme, focusArea: "", mustInclude: [], guidance: "" },
      avoidRepeats,
    )
  }

  async function requestDay(row: OutlineRow, prompt: string): Promise<DayResult> {
    const { proposal, messageId, message, skipped } = await $fetch<DayDraftResponse>(
      `/api/trips/${tripId}/days/${row.dayId}/ai`,
      { method: "POST", body: { prompt, intent: "fill_gaps", runId } },
    )
    if (skipped) return "already"
    // Nothing fit, so the server gave the credit back.
    if (!proposal || !messageId) return "nothing-fits"
    if (creditsRemaining.value) creditsRemaining.value -= 1
    options.onDraft({ proposal, messageId, message })
    return "drafted"
  }

  /** In short steps, so Cancel is answered straight away. */
  async function pause(ms: number): Promise<void> {
    pausing.value = true
    for (let left = ms; left > 0 && !cancelling.value; left -= WAIT_STEP_MS) {
      await wait(Math.min(left, WAIT_STEP_MS))
    }
    pausing.value = false
  }

  async function draftDay(
    row: OutlineRow,
    prompt: string,
    waits = 0,
  ): Promise<DayResult | EarlyStop> {
    try {
      return await requestDay(row, prompt)
    } catch (e) {
      const status = statusOf(e)
      if (isOutOfCredits(e)) return "out-of-credits"
      if (status === 429) {
        if (waits === MAX_WAITS_PER_DAY) return "failed"
        await pause(rateLimitWaitMs(e))
        return cancelling.value ? "cancelled" : draftDay(row, prompt, waits + 1)
      }
      if (status === 409) return "busy"
      if (status !== 400 || prompt === GENERIC_PROMPT) return "failed"
      // The server refused the wording. The AI's own can go; the user's can't.
      const theirs = row.theme.trim() !== row.entry?.theme.trim()
      return theirs ? "bad-theme" : draftDay(row, GENERIC_PROMPT, waits)
    }
  }

  /** One day at a time, so each day sees the drafts before it and doesn't repeat them. */
  async function draft(chosen = rows.value.filter((row) => row.ticked)): Promise<void> {
    if (phase.value === "drafting" || chosen.length === 0) return
    const redone = new Set(chosen.map((row) => row.dayId))
    outcomes.value = retrying ? outcomes.value.filter((o) => !redone.has(o.dayId)) : []
    targets.value = chosen
    currentIndex.value = 0
    cancelling.value = false
    stop.value = null
    sheetOpen.value = false
    phase.value = "drafting"
    for (const [i, row] of chosen.entries()) {
      if (cancelling.value) {
        stop.value = "cancelled"
        break
      }
      currentIndex.value = i
      const result = await draftDay(row, promptFor(row))
      if (result === "out-of-credits" || result === "cancelled") {
        if (result === "out-of-credits") creditsRemaining.value = 0
        stop.value = result
        break
      }
      const outcome = { dayId: row.dayId, dayNumber: row.dayNumber, result }
      outcomes.value = [...outcomes.value, outcome].toSorted((a, b) => a.dayNumber - b.dayNumber)
    }
    phase.value = "done"
  }

  function cancel(): void {
    cancelling.value = true
  }

  async function retry(): Promise<void> {
    const again = retryable.value
    retrying = true
    if (!outcomes.value.some((o) => o.result === "bad-theme")) return draft(again)
    rows.value = again.map((row) => ({ ...row, ticked: true }))
    phase.value = "outline"
    sheetOpen.value = true
  }

  async function keepAll(): Promise<{ kept: number[]; failed: number[] }> {
    const kept: number[] = []
    const failed: number[] = []
    for (const { dayId, dayNumber, result } of outcomes.value) {
      if (result !== "drafted") continue
      const answer = await options.keepDraft(dayId)
      if (answer === "kept") kept.push(dayNumber)
      if (answer === "failed") failed.push(dayNumber)
    }
    return { kept, failed }
  }

  /** Put the finished result away. */
  function dismiss(): void {
    outcomes.value = []
    if (phase.value === "done") phase.value = "idle"
  }

  if (getCurrentScope()) onScopeDispose(cancel)

  return {
    phase,
    sheetOpen,
    loading,
    offer,
    errorMessage,
    noticeMessage,
    creditsRemaining,
    rows,
    targets,
    currentIndex,
    cancelling,
    pausing,
    outcomes,
    doneText,
    canRetry,
    open,
    close,
    start,
    draft,
    cancel,
    retry,
    keepAll,
    dismiss,
  }
}

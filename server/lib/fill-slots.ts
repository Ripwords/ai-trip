import { haversineKm } from "../utils/geo"
import { normalizeSuggestedTime } from "./normalize-ai-output"
import { parseClockMinutes, parseOpeningWindow } from "../utils/schedule"

export interface ExistingStop {
  startMinutes: number | null
  durationMinutes: number | null
  lat: number | null
  lng: number | null
}

export interface NewStop {
  preferredMinutes: number | null
  durationMinutes: number | null
  lat: number | null
  lng: number | null
  window: { openMinutes: number; closeMinutes: number } | "closed" | null
}

const DEFAULT_DURATION = 60
const BUFFER = 15
const STEP = 5
/** A lunch moved further than this from where it was meant to be isn't lunch. */
const MAX_SHIFT = 120
const DAY_START = 9 * 60
const DAY_END = 21 * 60
const MIDNIGHT = 24 * 60

interface Slot {
  start: number
  end: number
  lat: number | null
  lng: number | null
}

/** Straight-line estimate at city speed. Real segments are computed after the save. */
function gapMinutes(a: Slot, b: Slot): number {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return BUFFER
  const km = haversineKm({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng })
  return BUFFER + Math.ceil((km * 1.3 * 60) / 25)
}

function clashes(a: Slot, b: Slot): boolean {
  const gap = gapMinutes(a, b)
  return a.start < b.end + gap && b.start < a.end + gap
}

function* startTimes(preferred: number | null): Generator<number> {
  if (preferred === null) {
    for (let t = DAY_START; t <= DAY_END; t += STEP) yield t
    return
  }
  yield preferred
  for (let shift = STEP; shift <= MAX_SHIFT; shift += STEP) {
    yield preferred + shift
    yield preferred - shift
  }
}

/** Find room for new stops around the timed ones, without moving any of them. */
export function placeNewStops(params: { existing: ExistingStop[]; candidates: NewStop[] }): {
  placed: { index: number; startMinutes: number }[]
  skipped: number[]
} {
  const taken: Slot[] = params.existing.flatMap((s) =>
    s.startMinutes === null
      ? []
      : [
          {
            start: s.startMinutes,
            end: s.startMinutes + (s.durationMinutes ?? DEFAULT_DURATION),
            lat: s.lat,
            lng: s.lng,
          },
        ],
  )
  const placed: { index: number; startMinutes: number }[] = []
  const skipped: number[] = []

  params.candidates.forEach((candidate, index) => {
    const { window } = candidate
    const duration = candidate.durationMinutes ?? DEFAULT_DURATION
    if (window !== "closed") {
      for (const start of startTimes(candidate.preferredMinutes)) {
        const slot: Slot = { start, end: start + duration, lat: candidate.lat, lng: candidate.lng }
        if (start < 0 || slot.end > MIDNIGHT) continue
        if (window && (start < window.openMinutes || slot.end > window.closeMinutes)) continue
        if (taken.some((t) => clashes(t, slot))) continue
        taken.push(slot)
        placed.push({ index, startMinutes: start })
        return
      }
    }
    skipped.push(index)
  })

  return { placed, skipped }
}

interface FillRow {
  id: string
  suggestedTime: string | null
  sortOrder: number
  estimatedDurationMinutes: number | null
  lat: number | null
  lng: number | null
}

interface FillSuggestion {
  name: string
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
  lat: number | null
  lng: number | null
  openingHours: string[] | null
}

export type FillOrderEntry = { id: string } | { insert: number }

const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`

/**
 * What Fill saves on a day that already has stops: times for the new ones, and
 * one display order in which the existing stops keep their relative positions.
 */
export function planFill(params: {
  date: string
  existing: FillRow[]
  suggestions: FillSuggestion[]
}): {
  inserts: { index: number; suggestedTime: string }[]
  order: FillOrderEntry[]
  skippedNames: string[]
} {
  const { date, suggestions } = params
  const rows = params.existing.toSorted((a, b) => a.sortOrder - b.sortOrder)
  const startOf = (time: string | null) => parseClockMinutes(normalizeSuggestedTime(time))

  const { placed, skipped } = placeNewStops({
    existing: rows.map((r) => ({
      startMinutes: startOf(r.suggestedTime),
      durationMinutes: r.estimatedDurationMinutes,
      lat: r.lat,
      lng: r.lng,
    })),
    candidates: suggestions.map((s) => ({
      preferredMinutes: startOf(s.suggestedTime),
      durationMinutes: s.estimatedDurationMinutes,
      lat: s.lat,
      lng: s.lng,
      window: parseOpeningWindow(s.openingHours, date),
    })),
  })

  const entries: { start: number | null; entry: FillOrderEntry }[] = rows.map((r) => ({
    start: startOf(r.suggestedTime),
    entry: { id: r.id },
  }))
  for (const p of placed.toSorted((a, b) => a.startMinutes - b.startMinutes)) {
    const before = entries.findLastIndex((e) => e.start !== null && e.start <= p.startMinutes)
    const after = entries.findIndex((e) => e.start !== null)
    const at = before !== -1 ? before + 1 : after !== -1 ? after : entries.length
    entries.splice(at, 0, { start: p.startMinutes, entry: { insert: p.index } })
  }

  return {
    inserts: placed.map((p) => ({ index: p.index, suggestedTime: toClock(p.startMinutes) })),
    order: entries.map((e) => e.entry),
    skippedNames: skipped.map((i) => suggestions[i]!.name),
  }
}

/** Fill may only add. Whatever else the model returns for existing stops is ignored. */
export function additionsOnly<
  T extends {
    removals: unknown[]
    updates: unknown[]
    orderedActivities?: unknown[]
    shouldOptimize: boolean
  },
>(result: T): T {
  return {
    ...result,
    removals: [],
    updates: [],
    orderedActivities: undefined,
    shouldOptimize: false,
  }
}

export function fillMessage(params: {
  date: string
  added: number
  skippedNames: string[]
  unlocatedNames: string[]
}): string {
  const date = new Date(`${params.date}T00:00:00`)
  const day = `${date.toLocaleDateString("en-US", { weekday: "short" })} ${date.getDate()}`
  if (params.added === 0) return `Nothing fits in ${day}'s free time. No credit used.`
  const parts = [`Added ${params.added} stop${params.added === 1 ? "" : "s"} to ${day}.`]
  if (params.skippedNames.length > 0) parts.push(`No room for ${params.skippedNames.join(", ")}.`)
  if (params.unlocatedNames.length > 0) {
    parts.push(`Couldn't find ${params.unlocatedNames.join(", ")} on Google Maps.`)
  }
  return parts.join(" ")
}

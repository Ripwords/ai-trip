import { randomUUID } from "node:crypto"
import type { Proposal } from "../../shared/utils/discuss-sse"
import { filterDuplicateActivities } from "../utils/activity-dedup"
import {
  computeSchedule,
  orderDayActivities,
  parseClockMinutes,
  parseOpeningTime,
  parseOpeningWindow,
} from "../utils/schedule"
import type { TransportMode } from "../utils/transport"
import type { AIActivity } from "./ai"
import { partitionGeocoded, type EnrichedActivity, type enrichItinerary } from "./enrich"
import { fillMessage, planFill, type FillRow } from "./fill-slots"
import type { getDistanceMatrix } from "./google-maps"
import { clampDurationMinutes, normalizeSuggestedTime } from "./normalize-ai-output"
import { consecutiveTravelTimes } from "./travel-times"

type AddProposal = Extract<Proposal, { kind: "add-activities" }>
type DraftedStop = AIActivity & Pick<EnrichedActivity, "placeId" | "lat" | "lng" | "address">
export type DraftProposal = Omit<AddProposal, "payload"> & {
  payload: { activities: DraftedStop[] }
}

interface Point {
  lat: number | null
  lng: number | null
}

export interface DraftInput {
  day: {
    id: string
    dayNumber: number
    date: string
    activities: (FillRow & { name: string; type: string })[]
  }
  location: string
  coords?: { lat: number; lng: number }
  transportMode: TransportMode
  startLocation: Point | null
  /** Stops planned or waiting as drafts on the trip's other days. */
  otherStops?: { name: string; placeId?: string | null }[]
}

export interface DraftDeps {
  suggest: () => Promise<AIActivity[]>
  enrich: typeof enrichItinerary
  fetchMatrix: typeof getDistanceMatrix
  /** Saves the card in the chat and returns the message id. Throws when it can't. */
  store: (turn: { content: string; proposals: DraftProposal[] }) => Promise<string>
  /** Takes the rest of the price. Runs only once the AI has answered. */
  charge: () => Promise<void>
  refund: () => Promise<void>
}

export interface DraftResult {
  message: string
  proposal: DraftProposal | null
  messageId: string | null
}

const START_OF_DAY = 9 * 60
const EARLIEST_DEPARTURE = 7 * 60

async function travelFromStart(
  start: Point | null,
  first: Point | undefined,
  mode: TransportMode,
  fetchMatrix: DraftDeps["fetchMatrix"],
): Promise<number> {
  if (start?.lat == null || start.lng == null || first?.lat == null || first.lng == null) return 0
  try {
    const matrix = await fetchMatrix(
      [{ lat: start.lat, lng: start.lng }],
      [{ lat: first.lat, lng: first.lng }],
      mode,
    )
    return Math.ceil((matrix[0]?.[0]?.duration?.value ?? 0) / 60)
  } catch {
    return 0
  }
}

/** Times for a day with nothing on it yet, with room to travel between the stops. */
async function scheduleEmptyDay(
  stops: EnrichedActivity[],
  input: DraftInput,
  fetchMatrix: DraftDeps["fetchMatrix"],
): Promise<EnrichedActivity[]> {
  if (stops.length < 2) {
    return stops.map((s) => ({
      ...s,
      suggestedTime: normalizeSuggestedTime(s.suggestedTime) ?? "09:00",
    }))
  }
  const ordered = orderDayActivities(stops.map((s, i) => ({ ...s, id: String(i) })))
  const travelTimes = await consecutiveTravelTimes(ordered, fetchMatrix, input.transportMode)
  const intended = ordered.flatMap((s) => parseClockMinutes(s.suggestedTime) ?? [])
  const earliest = intended.length > 0 ? Math.min(...intended) : null
  const startTravelTimeMinutes = await travelFromStart(
    input.startLocation,
    ordered[0],
    input.transportMode,
    fetchMatrix,
  )
  const start =
    earliest !== null && startTravelTimeMinutes > 0
      ? Math.max(EARLIEST_DEPARTURE, earliest - startTravelTimeMinutes)
      : (earliest ?? START_OF_DAY)
  const schedule = computeSchedule({
    activities: ordered.map((s) => ({
      id: s.id,
      name: s.name,
      estimatedDurationMinutes: clampDurationMinutes(s.estimatedDurationMinutes),
      lat: s.lat,
      lng: s.lng,
      openingMinutes: parseOpeningTime(s.openingHours, input.day.date),
      preferredMinutes: parseClockMinutes(s.suggestedTime),
    })),
    travelTimes,
    startHour: Math.floor(start / 60),
    startMinute: start % 60,
    startTravelTimeMinutes,
    bufferMinutes: 15,
  })
  return schedule
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    .flatMap(({ id, suggestedTime }) => {
      const stop = stops[Number(id)]
      return stop ? [{ ...stop, suggestedTime }] : []
    })
}

function fitAroundStops(stops: EnrichedActivity[], day: DraftInput["day"]) {
  const plan = planFill({ date: day.date, existing: day.activities, suggestions: stops })
  return {
    skippedNames: plan.skippedNames,
    placed: plan.inserts.flatMap(({ index, suggestedTime }) => {
      const stop = stops[index]
      return stop ? [{ ...stop, suggestedTime }] : []
    }),
  }
}

const MAY_REPEAT = new Set(["hotel", "transport"])

/** Drops places that are shut that weekday or that the traveler would visit twice. */
function pickUsable(stops: EnrichedActivity[], input: DraftInput) {
  const taken = [...input.day.activities, ...(input.otherStops ?? [])]
  const usable: EnrichedActivity[] = []
  const closedNames: string[] = []
  const repeatNames: string[] = []
  for (const stop of stops) {
    const { duplicates } = filterDuplicateActivities([stop], [...taken, ...usable])
    if (duplicates.length > 0 && !MAY_REPEAT.has(stop.type)) repeatNames.push(stop.name)
    else if (parseOpeningWindow(stop.openingHours, input.day.date) === "closed") {
      closedNames.push(stop.placeName ?? stop.name)
    } else usable.push(stop)
  }
  return { usable, closedNames, repeatNames }
}

function draftProposal(stops: EnrichedActivity[], day: DraftInput["day"]): DraftProposal {
  return {
    id: randomUUID(),
    dayId: day.id,
    kind: "add-activities",
    summary: `Suggested for Day ${day.dayNumber}`,
    draft: true,
    payload: {
      activities: stops.map((s) => ({
        name: s.placeName ?? s.name,
        type: s.type,
        description: s.description,
        suggestedTime: s.suggestedTime,
        estimatedDurationMinutes:
          clampDurationMinutes(s.estimatedDurationMinutes) ?? s.estimatedDurationMinutes,
        costEstimate: s.costEstimate,
        tags: s.tags,
        placeId: s.placeId,
        lat: s.lat,
        lng: s.lng,
        address: s.address,
      })),
    },
  }
}

function notFoundMessage(names: string[]): string {
  return names.length === 1
    ? `Couldn't find "${names[0]}" on Google Maps. Try a more specific request.`
    : "Couldn't find any of those places on Google Maps. Try a more specific request."
}

/**
 * Suggests stops for one day and saves them as a card for the traveler to
 * accept. It never writes to the plan. Whatever delivers no card is refunded.
 */
export async function draftStops(input: DraftInput, deps: DraftDeps): Promise<DraftResult> {
  const { day } = input
  const fail = async (statusCode: number, message: string, cause?: unknown): Promise<never> => {
    if (cause) console.error("[draft-stops]", message, cause)
    await deps.refund()
    throw createError({ statusCode, message })
  }

  const ideas = await deps
    .suggest()
    .catch((e: unknown) => fail(502, "AI service is temporarily unavailable. Please try again.", e))
  await deps.charge()

  const nothingNew = async (skippedNames: string[] = []): Promise<DraftResult> => {
    await deps.refund()
    const message = fillMessage({
      dayNumber: day.dayNumber,
      added: 0,
      skippedNames,
      unlocatedNames: [],
    })
    return { message, proposal: null, messageId: null }
  }

  const { fresh } = filterDuplicateActivities(ideas, day.activities)
  if (fresh.length === 0) return nothingNew()

  const enriched = await deps
    .enrich(
      { days: [{ dayNumber: day.dayNumber, theme: "", activities: fresh }] },
      input.location,
      input.coords,
    )
    .catch((e: unknown) =>
      fail(502, "Couldn't look those places up on Google Maps. Please try again.", e),
    )
  const { located, unlocated } = partitionGeocoded(enriched.days[0]?.activities ?? [])
  const unlocatedNames = unlocated.map((a) => a.name)
  if (located.length === 0) return fail(422, notFoundMessage(unlocatedNames))

  const { usable, closedNames, repeatNames } = pickUsable(located, input)
  if (usable.length === 0) return nothingNew()

  const { placed, skippedNames } =
    day.activities.length > 0
      ? fitAroundStops(usable, day)
      : {
          placed: await scheduleEmptyDay(usable, input, deps.fetchMatrix).catch((e: unknown) =>
            fail(502, "Couldn't work out travel times. Please try again.", e),
          ),
          skippedNames: [],
        }
  if (placed.length === 0) return nothingNew(skippedNames)

  const proposal = draftProposal(placed, day)
  const message = fillMessage({
    dayNumber: day.dayNumber,
    added: placed.length,
    skippedNames,
    unlocatedNames,
    closedNames,
    repeatNames,
  })
  const messageId = await deps
    .store({ content: message, proposals: [proposal] })
    .catch((e: unknown) =>
      fail(500, "Couldn't save the suggestions. No credit used. Please try again.", e),
    )
  return { message, proposal, messageId }
}

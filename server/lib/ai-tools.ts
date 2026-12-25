import "zod/compile"
import { randomUUID } from "node:crypto"
import { asc, eq } from "drizzle-orm"
import { z } from "zod"
import { tool } from "ai"
import { dayNotesKey, type TripDayNote } from "#shared/utils/day-notes"
import { db } from "../db"
import { activities, itineraryDays } from "../db/schema"
import { searchPlace, getPlaceDetails, getDistanceMatrix } from "./google-maps"
import { loadDayNotes } from "./day-notes"
import { reviewItinerary, type ReviewableFlight } from "./itinerary-review"
import { getTripFlightsForUser } from "./trip-flights"
import { getTripWithRelations } from "./trips"
import { resolvePlace, type EnrichDeps } from "./enrich"
import { proposalSchema, verifyAccommodation, type Proposal } from "./proposals"
import { resolveTargetDay, resolveTargetDays, type DayRef } from "./proposal-targeting"
import { orderDayActivities } from "../utils/schedule"
import { filterDuplicateActivities } from "../utils/activity-dedup"
import { closedDays } from "./closed-days"
import { timesOutOfOrder } from "../../shared/utils/times-out-of-order"
import type { TransportMode } from "../utils/transport"
import {
  chatSearchCacheKey,
  MAX_WEB_SEARCHES_PER_TURN,
  searchWebText,
  webResultsBlock,
} from "./web-search"
import { NOTE_LEFT_OUT } from "./discuss-context"
import { addTurnCard, CARD_WAITING, type CardResult } from "./turn-cards"
import { detectInjection, escapeCtx } from "../utils/sanitize"
import { costAnchorHint } from "./currency-context"
import { hasNeed, mergeMustRespect } from "../../shared/utils/must-respect"
import { pinnedMessage, pinnedNames } from "./pins"

async function validateActivityIds(
  dayId: string,
  ids: string[],
  { changes = false }: { changes?: boolean } = {},
): Promise<
  | {
      ok: true
      names: Record<string, string>
      stops: { id: string; name: string; suggestedTime: string | null; placeId: string | null }[]
    }
  | { ok: false; error: string }
> {
  const rows = await db.query.activities.findMany({
    where: eq(activities.itineraryDayId, dayId),
    columns: { id: true, name: true, locked: true, suggestedTime: true, placeId: true },
    orderBy: [asc(activities.sortOrder)],
  })
  const known = new Map(rows.map((r) => [r.id, r.name]))
  const unknown = ids.filter((id) => !known.has(id))
  if (unknown.length > 0) {
    const knownList = rows.map((r) => `[${r.id}] ${r.name}`).join("; ")
    return {
      ok: false,
      error: `Unknown activity ids: ${unknown.join(", ")}. Pick from the bracketed ids in the trip context. Known activities for this day: ${knownList || "(none)"}`,
    }
  }
  const pinned = changes ? pinnedNames(rows, ids) : []
  if (pinned.length > 0) {
    return {
      ok: false,
      error: `${pinnedMessage(pinned)} Leave pinned stops as they are and tell the traveler which one is pinned.`,
    }
  }
  return {
    ok: true,
    names: Object.fromEntries(ids.map((id) => [id, known.get(id) ?? ""])),
    stops: rows,
  }
}

const comparableName = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase()

export interface TripToolsContext {
  tripId: string
  activeDayId: string
  days: DayRef[]
  transportMode: TransportMode
  currencyCode: string
  /**
   * Flights are user-scoped (see trip-flights.ts), so runReview can only
   * include flight findings when it knows whose flights to load. Optional:
   * without it the review still runs, just without flight bounds.
   */
  userId?: string
  /** Public holidays on the trip's days, so a search can say hours may differ. */
  dayNotes?: TripDayNote[]
  /** dayNotesKey of the trip that `dayNotes` was made from. */
  dayNotesKey?: string
}

/** A failed lookup has to reach the traveler as one, never as a guess. */
export function distanceResult(matrix: Awaited<ReturnType<typeof getDistanceMatrix>>) {
  const el = matrix[0]?.[0]
  if (!el || el.status !== "OK") {
    return {
      ok: false as const,
      error:
        "The travel time could not be checked. If it matters to your answer, say it could not be checked, and call any figure of your own a guess.",
    }
  }
  return {
    ok: true as const,
    durationSeconds: el.duration?.value ?? null,
    distanceMeters: el.distance?.value ?? null,
    durationText: el.duration?.text ?? null,
    distanceText: el.distance?.text ?? null,
  }
}

export function createTripTools(
  ctx: TripToolsContext,
  places: EnrichDeps = { searchPlace, getPlaceDetails },
) {
  const usuallyClosedOn = (openingHours: string[] | null | undefined) =>
    closedDays(ctx.days, openingHours).map((d) => `Day ${d.dayNumber} (${d.weekday})`)
  const holidays = (ctx.dayNotes ?? []).flatMap((n) =>
    n.holidays.map(
      (h) =>
        `Day ${n.dayNumber}: ${escapeCtx(h.name)} in ${escapeCtx(h.place)}${h.estimated ? " (expected around this day)" : ""}`,
    ),
  )
  // About the trip and not the venue, which may be in another country.
  const holidaysOnThisTrip = holidays.length > 0 && {
    holidaysOnThisTrip: {
      note: "A holiday can only change a venue's hours if the venue is in the place named.",
      days: holidays,
    },
  }
  const openDays = ctx.days.filter((d) => d.id === ctx.activeDayId)

  const searchPlaces = tool({
    description:
      "Search Google Places for a venue by name and city. Returns up to 5 candidates with lat/lng and address. The first one also says which trip days it is usually closed on. Public holidays on the trip are listed apart, with the place each one applies to: a venue there may keep different hours that day (say to check, never say it is closed). Use this to verify a place exists before recommending it. (Use getPlaceDetails afterwards if you need rating, hours, or price level.)",
    inputSchema: z.object({
      query: z.string().describe("Place name plus city, e.g. 'Afuri Ramen Roppongi Tokyo'"),
      near: z
        .object({ lat: z.number(), lng: z.number() })
        .optional()
        .describe("Optional bias point for the search"),
    }),
    execute: async (input) => {
      const biased = input.near
        ? `${input.query} near ${input.near.lat},${input.near.lng}`
        : input.query
      const candidates = await places.searchPlace(biased)
      const top = candidates[0]
      const details = top ? await places.getPlaceDetails(top.placeId).catch(() => null) : null
      return {
        candidates: candidates.slice(0, 5).map((c, i) => ({
          name: c.name,
          placeId: c.placeId,
          address: c.formattedAddress ?? null,
          lat: c.lat,
          lng: c.lng,
          ...(i > 0
            ? { hours: "not checked, look this one up by name before offering it" }
            : details && {
                usuallyClosedOn: usuallyClosedOn(details.openingHours),
                ...(closedDays(openDays, details.openingHours).length > 0 && {
                  note: "Closed on the open day. If this is for that day, search for another place and don't name this one.",
                }),
              }),
        })),
        ...holidaysOnThisTrip,
      }
    },
  })

  const getPlaceDetailsTool = tool({
    description:
      "Get opening hours, rating, price level, and photos for a Google Place by placeId.",
    inputSchema: z.object({ placeId: z.string() }),
    execute: async (input) => {
      const details = await places.getPlaceDetails(input.placeId)
      if (!details) return { found: false }
      return {
        found: true,
        details,
        usuallyClosedOn: usuallyClosedOn(details.openingHours),
        ...holidaysOnThisTrip,
      }
    },
  })

  const getDistance = tool({
    description:
      "Get travel time and distance between two coordinates using the configured transport mode. Returns duration in seconds and distance in meters (plus human-readable text fields).",
    inputSchema: z.object({
      from: z.object({ lat: z.number(), lng: z.number() }),
      to: z.object({ lat: z.number(), lng: z.number() }),
    }),
    execute: async (input) => {
      try {
        return distanceResult(await getDistanceMatrix([input.from], [input.to], ctx.transportMode))
      } catch (e: unknown) {
        console.error("[getDistance] Lookup failed:", e)
        return distanceResult([])
      }
    },
  })

  const readDay = tool({
    description:
      "Read the current activities, accommodation, and travel segments for the day in scope.",
    inputSchema: z.object({}),
    execute: async () => {
      const day = await db.query.itineraryDays.findFirst({
        where: eq(itineraryDays.id, ctx.activeDayId),
        with: {
          activities: { orderBy: (a, { asc }) => [asc(a.sortOrder)] },
          travelSegments: true,
        },
      })
      if (!day) return { error: "day not found" }

      // Project instead of returning the row. A tool result is validated
      // against the AI SDK's jsonValueSchema before the NEXT step runs, and
      // that admits only null/string/number/boolean/object/array. Drizzle
      // hands back `timestamp` columns as JS `Date`, so `updatedAt` here and
      // `lastEnrichAttempt` on each activity failed it, and every turn in
      // which the model called readDay died with AI_InvalidPromptError one
      // step later. An allowlist keeps the next timestamp column from
      // silently doing it again; ai-tools.test.ts asserts the output against
      // the SDK's own schema.
      return {
        id: day.id,
        tripId: day.tripId,
        dayNumber: day.dayNumber,
        date: day.date,
        notes: day.notes && detectInjection(day.notes) ? NOTE_LEFT_OUT : day.notes,
        stayId: day.stayId,
        accommodationName: day.accommodationName,
        accommodationPlaceId: day.accommodationPlaceId,
        accommodationAddress: day.accommodationAddress,
        accommodationLat: day.accommodationLat,
        accommodationLng: day.accommodationLng,
        activities: day.activities.map((a) => ({
          id: a.id,
          itineraryDayId: a.itineraryDayId,
          name: a.name,
          placeId: a.placeId,
          type: a.type,
          description: a.description,
          lat: a.lat,
          lng: a.lng,
          address: a.address,
          rating: a.rating,
          priceLevel: a.priceLevel,
          openingHours: a.openingHours,
          photos: a.photos,
          suggestedTime: a.suggestedTime,
          estimatedDurationMinutes: a.estimatedDurationMinutes,
          costEstimate: a.costEstimate,
          tags: a.tags,
          sortOrder: a.sortOrder,
          notes: a.notes && detectInjection(a.notes) ? NOTE_LEFT_OUT : a.notes,
          actualCost: a.actualCost,
        })),
        travelSegments: day.travelSegments.map((s) => ({
          id: s.id,
          itineraryDayId: s.itineraryDayId,
          fromActivityId: s.fromActivityId,
          toActivityId: s.toActivityId,
          durationSeconds: s.durationSeconds,
          distanceMeters: s.distanceMeters,
          durationText: s.durationText,
          distanceText: s.distanceText,
          mode: s.mode,
        })),
      }
    },
  })

  const readTripSummary = tool({
    description:
      "Read a trimmed view of the entire trip: destination, dates, preferences, and per-day activity names, times, and coordinates.",
    inputSchema: z.object({}),
    execute: async () => {
      const trip = await getTripWithRelations(ctx.tripId)
      if (!trip) return { error: "trip not found" }
      return summarizeTripForAgent(trip)
    },
  })

  const runReview = tool({
    description:
      "Run the deterministic itinerary review for the current trip. Returns critical/warning/suggestion findings (missing data, overlaps, travel-time blowouts, etc.). For the discuss agent: call this when the user explicitly asks 'what's wrong with my day/trip?'. For the reviewer agent: do NOT call — the deterministic findings are already injected into your prompt.",
    inputSchema: z.object({
      scope: z.enum(["day", "trip"]),
    }),
    execute: async (input) => {
      const trip = await getTripWithRelations(ctx.tripId)
      if (!trip) return { error: "trip not found" }
      // Flight bounds make arrival/departure-day findings possible. User-scoped;
      // degrades to no flight findings when unavailable.
      let flights: ReviewableFlight[] = []
      if (ctx.userId) {
        try {
          const rows = await getTripFlightsForUser({ tripId: ctx.tripId, userId: ctx.userId })
          flights = rows.map((f) => ({
            departureAirport: f.departureAirport,
            arrivalAirport: f.arrivalAirport,
            departureTimeLocal: f.departureTimeLocal,
            arrivalTimeLocal: f.arrivalTimeLocal,
          }))
        } catch (e: unknown) {
          console.error("[runReview] Flight context unavailable, proceeding without:", e)
        }
      }
      const dayNotes =
        ctx.dayNotes && ctx.dayNotesKey === dayNotesKey(trip)
          ? ctx.dayNotes
          : await loadDayNotes(trip)
      return reviewItinerary(
        { ...trip, flights, dayNotes },
        input.scope === "trip"
          ? { scope: input.scope }
          : { scope: input.scope, dayId: ctx.activeDayId },
      )
    },
  })

  return {
    searchPlaces,
    getPlaceDetails: getPlaceDetailsTool,
    getDistance,
    readDay,
    readTripSummary,
    runReview,
  }
}

/**
 * Trimmed trip view for agent tools. Keeps lat/lng per activity — the discuss
 * ROUTE CHECK needs locations for days other than the open one (readDay covers
 * the open day with full rows), and getDistance is unusable without coords.
 */
export function summarizeTripForAgent(trip: {
  destination: string
  startDate: string
  endDate: string
  preferences: unknown
  days: {
    id: string
    dayNumber: number
    date: string
    accommodationName: string | null
    activities: {
      name: string
      type: string
      suggestedTime: string | null
      estimatedDurationMinutes: number | null
      lat: number | null
      lng: number | null
    }[]
  }[]
}) {
  return {
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    preferences: trip.preferences,
    days: trip.days.map((d) => ({
      id: d.id,
      dayNumber: d.dayNumber,
      date: d.date,
      accommodation: d.accommodationName,
      activities: d.activities.map((a) => ({
        name: a.name,
        type: a.type,
        time: a.suggestedTime,
        duration: a.estimatedDurationMinutes,
        lat: a.lat,
        lng: a.lng,
      })),
    })),
  }
}

interface DiscussToolsContext extends TripToolsContext {
  /** Live USD→trip-currency rate for cost anchors; null degrades to static hints. */
  usdRate: number | null
  /** Trip destination, the area a place name is searched in when its id does not resolve. */
  destination?: string
  /** The trip's "Must respect" line, so a need already on it isn't offered again. */
  mustRespect?: string | null
}

/** The model names each stop beside its id, so a mixed-up id is caught here. */
function misnamedError(
  stops: { id: string; name: string }[],
  names: Record<string, string>,
): string | null {
  const wrong = stops.filter((s) => comparableName(s.name) !== comparableName(names[s.id] ?? ""))
  if (wrong.length === 0) return null
  const list = wrong.map((s) => `[${s.id}] is "${names[s.id]}", not "${s.name}"`).join("; ")
  return `${list}. Pass the id of the stop you mean, with its exact name.`
}

// Shared across every user and trip for 24h: travellers to the same city ask
// the same things, and each miss costs a Tavily credit. Empty results (no key,
// quota, timeout) are never cached, so a failed search is retried next time.
// Comparing "[webSearch] call" with "[webSearch] cache miss" log lines gives
// the hit rate.
const cachedChatSearch = defineCachedFunction(
  async (query: string): Promise<string> => {
    console.info("[webSearch] cache miss")
    return searchWebText(query)
  },
  {
    maxAge: 60 * 60 * 24,
    name: "chatWebSearch",
    group: "ai",
    getKey: chatSearchCacheKey,
    validate: (entry: { value?: string }) => Boolean(entry.value),
  },
)

export function createDiscussTools(
  ctx: DiscussToolsContext,
  collector: Proposal[],
  placeDeps?: EnrichDeps,
  search: (query: string) => Promise<string> = cachedChatSearch,
) {
  const trip = createTripTools(ctx, placeDeps)

  /** An error naming the first place that is shut on a day it is meant for. */
  async function closedError(
    stops: { name: string; placeId?: string | null }[],
    dayIds: string[],
  ): Promise<string | null> {
    const targets = ctx.days.filter((d) => d.date && dayIds.includes(d.id))
    if (targets.length === 0) return null
    const places = await Promise.all(
      stops.map((s) => resolvePlace(s, { destination: ctx.destination ?? "" }, placeDeps)),
    )
    for (const [i, stop] of stops.entries()) {
      const [closed] = closedDays(targets, places[i]?.openingHours)
      if (closed) {
        return `"${stop.name}" is usually closed on ${closed.weekday}s, which is Day ${closed.dayNumber}. Find another place that is open, and never offer this one for that day.`
      }
    }
    return null
  }

  const forDay = (dayId: string, result: CardResult): CardResult => {
    const day = ctx.days.find((d) => d.id === dayId)
    const open = ctx.days.find((d) => d.id === ctx.activeDayId)
    if (!result.ok || !day || !open || day === open) return result
    return {
      ok: true,
      status: `Card for Day ${day.dayNumber}, not the open day (Day ${open.dayNumber}). If the traveler didn't name Day ${day.dayNumber}, tell them so. ${result.status}`,
    }
  }
  // Tools are built per message, so this counts searches in one turn.
  let searchesThisTurn = 0

  function collect(proposal: Proposal): CardResult {
    const validated = proposalSchema.safeParse(proposal)
    if (!validated.success) return { ok: false, error: validated.error.message }
    return addTurnCard(collector, validated.data)
  }

  const webSearch = tool({
    description:
      "Search the web for real-world information: events, weather, current opening status, comparisons of named venues, festivals, holidays. Provide a single search query string.",
    inputSchema: z.object({
      query: z.string().describe("A single web search query string."),
    }),
    execute: async (inputData) => {
      // searchWebText sanitizes each hit on its own and never throws. The
      // fence matters more here than in the planner: the discuss agent holds
      // mutating propose* tools, so text in a search result would be talking
      // to something that can propose destructive edits.
      // Counted before the await, so parallel calls in one step can't all slip past.
      if (searchesThisTurn >= MAX_WEB_SEARCHES_PER_TURN) {
        return {
          results: "",
          note: `Search limit reached (${MAX_WEB_SEARCHES_PER_TURN} per message). Answer from the results you already have and tell the user what to confirm.`,
        }
      }
      searchesThisTurn++
      console.info("[webSearch] call")
      return { results: webResultsBlock(await search(inputData.query)) }
    },
  })

  const newStopSchema = z.object({
    name: z.string(),
    type: z.enum([
      "attraction",
      "restaurant",
      "hotel",
      "transport",
      "shopping",
      "entertainment",
      "museum",
      "park",
      "cafe",
      "bar",
      "spa",
    ]),
    description: z.string(),
    suggestedTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    estimatedDurationMinutes: z
      .number()
      .int()
      .positive()
      .describe("Time spent AT the venue only; never includes travel time."),
    costEstimate: z.number().min(0).describe(costAnchorHint(ctx.currencyCode, ctx.usdRate)),
    tags: z.array(z.string()),
    placeId: z.string().nullable().optional(),
    lat: z.number().nullable().optional(),
    lng: z.number().nullable().optional(),
    address: z.string().nullable().optional(),
  })

  const proposeAddActivities = tool({
    description: `Suggest adding one or more activities to the target day. Defaults to the open day; pass \`dayId\` (a \`[day:…]\` id from the trip context) to target another day, or \`dayIds\` to add the same thing to several days (one card per day). ONLY use after verifying the place via searchPlaces. All costEstimate values MUST be in the trip currency (${ctx.currencyCode}) — do NOT convert to USD.`,
    inputSchema: z.object({
      summary: z.string().min(1),
      dayId: z.string().uuid().optional(),
      dayIds: z.array(z.string().uuid()).min(1).optional(),
      activities: z.array(newStopSchema),
    }),
    execute: async (input) => {
      const targets = resolveTargetDays(ctx.days, ctx.activeDayId, {
        dayId: input.dayId,
        dayIds: input.dayIds,
      })
      if (!targets.ok) return { ok: false, error: targets.error }
      const closed = await closedError(input.activities, targets.dayIds)
      if (closed) return { ok: false, error: closed }
      for (const dayId of targets.dayIds) {
        const result = collect({
          id: randomUUID(),
          kind: "add-activities",
          dayId,
          summary: input.summary,
          payload: { activities: input.activities },
        })
        if (!result.ok) return result
      }
      const waiting: CardResult = { ok: true, status: CARD_WAITING }
      const [only, ...others] = targets.dayIds
      return only && others.length === 0 ? forDay(only, waiting) : waiting
    },
  })

  const proposeRemoveActivities = tool({
    description:
      "Suggest removing one or more activities from a day. For each, pass the bracketed id AND the name shown beside it in the trip context; a pair that doesn't match is refused. Defaults to the open day; pass `dayId` to target another.",
    inputSchema: z.object({
      summary: z.string().min(1),
      activities: z.array(z.object({ id: z.string(), name: z.string() })).min(1),
      dayId: z.string().uuid().optional(),
    }),
    execute: async (input) => {
      const target = resolveTargetDay(ctx.days, ctx.activeDayId, input.dayId)
      if (!target.ok) return { ok: false, error: target.error }
      const activityIds = input.activities.map((a) => a.id)
      const idCheck = await validateActivityIds(target.dayId, activityIds, { changes: true })
      if (!idCheck.ok) return idCheck
      const misnamed = misnamedError(input.activities, idCheck.names)
      if (misnamed) return { ok: false, error: misnamed }
      return collect({
        id: randomUUID(),
        kind: "remove-activities",
        dayId: target.dayId,
        summary: input.summary,
        activityNames: idCheck.names,
        payload: { activityIds },
      })
    },
  })

  const proposeReschedule = tool({
    description:
      "Change the start time and/or duration of activities on a day. Pass the bracketed ids from the trip context. estimatedDurationMinutes is activity-only and never includes travel time. Defaults to the open day; pass `dayId` to target another.",
    inputSchema: z.object({
      summary: z.string().min(1),
      updates: z.array(
        z.object({
          activityId: z.string(),
          // Was undescribed free text, so "7pm" reached proposalSchema and
          // failed there with a raw zod message instead of at the tool call.
          suggestedTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be HH:MM"),
          estimatedDurationMinutes: z.number().int().positive(),
        }),
      ),
      dayId: z.string().uuid().optional(),
    }),
    execute: async (input) => {
      const target = resolveTargetDay(ctx.days, ctx.activeDayId, input.dayId)
      if (!target.ok) return { ok: false, error: target.error }
      const idCheck = await validateActivityIds(
        target.dayId,
        input.updates.map((u) => u.activityId),
        { changes: true },
      )
      if (!idCheck.ok) return idCheck
      return collect({
        id: randomUUID(),
        kind: "reschedule",
        dayId: target.dayId,
        summary: input.summary,
        activityNames: idCheck.names,
        payload: { updates: input.updates },
      })
    },
  })

  const proposeReorder = tool({
    description:
      "Reorder existing activities on a day. orderedActivityIds is the new sequence using bracketed ids from the trip context. You can list a partial subset (those move to the front in the given order; unlisted activities keep their relative order behind them). Use this when the user wants to rearrange the sequence WITHOUT changing times (combine with proposeReschedule when both are needed). Defaults to the open day; pass `dayId` to target another.",
    inputSchema: z.object({
      summary: z.string().min(1),
      orderedActivityIds: z
        .array(z.string())
        .min(1)
        .describe("Activity ids in the new sequence (top of the day first)."),
      dayId: z.string().uuid().optional(),
    }),
    execute: async (input) => {
      const target = resolveTargetDay(ctx.days, ctx.activeDayId, input.dayId)
      if (!target.ok) return { ok: false, error: target.error }
      const idCheck = await validateActivityIds(target.dayId, input.orderedActivityIds)
      if (!idCheck.ok) return idCheck
      if (timesOutOfOrder(orderDayActivities(idCheck.stops, input.orderedActivityIds))) {
        return {
          ok: false,
          error:
            "Stops keep their times, so this order would leave the day's times out of order. Use proposeReschedule with a new start time for each stop on the better route instead.",
        }
      }
      return collect({
        id: randomUUID(),
        kind: "reorder-activities",
        dayId: target.dayId,
        summary: input.summary,
        activityNames: idCheck.names,
        payload: { orderedActivityIds: input.orderedActivityIds },
      })
    },
  })

  const proposeSetAccommodation = tool({
    description:
      "Set or change accommodation for a day. Use searchPlaces to find the venue first and pass its placeId. The place is resolved through Google Maps — its name, address and coordinates come from Google — and a place Google cannot find is refused. Defaults to the open day; pass `dayId` to target another.",
    inputSchema: z.object({
      summary: z.string().min(1),
      name: z.string(),
      placeId: z.string().nullable().optional(),
      dayId: z.string().uuid().optional(),
    }),
    execute: async (input) => {
      const target = resolveTargetDay(ctx.days, ctx.activeDayId, input.dayId)
      if (!target.ok) return { ok: false, error: target.error }
      // Resolve now so the card shows the real place, not the model's claim.
      // Apply re-verifies the place id again (see applyProposal).
      const stay = await verifyAccommodation(
        { name: input.name, placeId: input.placeId ?? null },
        { destination: ctx.destination ?? "" },
        placeDeps,
      )
      if (!stay) {
        return {
          ok: false,
          error: `Couldn't find "${input.name}" on Google Maps. Use searchPlaces to find a real venue and pass its placeId.`,
        }
      }
      return collect({
        id: randomUUID(),
        kind: "set-accommodation",
        dayId: target.dayId,
        summary: input.summary,
        payload: stay,
      })
    },
  })

  const proposeSwapActivity = tool({
    description:
      "Suggest replacing one stop with another, as a single all-or-nothing change: the new place takes the old one's position in the day. Use this instead of a remove plus an add. Verify the new place via searchPlaces first. Pass the old stop's bracketed id AND its name. Defaults to the open day; pass `dayId` to target another.",
    inputSchema: z.object({
      summary: z.string().min(1),
      replace: z.object({ id: z.string(), name: z.string() }),
      activity: newStopSchema,
      dayId: z.string().uuid().optional(),
    }),
    execute: async (input) => {
      const target = resolveTargetDay(ctx.days, ctx.activeDayId, input.dayId)
      if (!target.ok) return { ok: false, error: target.error }
      const idCheck = await validateActivityIds(target.dayId, [input.replace.id], { changes: true })
      if (!idCheck.ok) return idCheck
      const misnamed = misnamedError([input.replace], idCheck.names)
      if (misnamed) return { ok: false, error: misnamed }
      const others = idCheck.stops.filter((s) => s.id !== input.replace.id)
      if (filterDuplicateActivities([input.activity], others).fresh.length === 0) {
        return {
          ok: false,
          error: `"${input.activity.name}" is already on this day, so this would not add anything. Pick a different place, or suggest removing "${input.replace.name}" instead.`,
        }
      }
      const closed = await closedError([input.activity], [target.dayId])
      if (closed) return { ok: false, error: closed }
      return collect({
        id: randomUUID(),
        kind: "swap-activity",
        dayId: target.dayId,
        summary: input.summary,
        activityNames: idCheck.names,
        payload: { activityId: input.replace.id, activity: input.activity },
      })
    },
  })

  const proposeMoveActivity = tool({
    description:
      "Suggest moving one existing stop to a different day, with its start time there. Use this instead of a remove plus an add: the stop keeps its votes, comments and expenses. Pass the stop's bracketed id AND its name. `dayId` is the day it is on now (defaults to the open day). For a new time on the same day use proposeReschedule.",
    inputSchema: z.object({
      summary: z.string().min(1),
      activity: z.object({ id: z.string(), name: z.string() }),
      toDayId: z.string().uuid(),
      suggestedTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be HH:MM"),
      dayId: z.string().uuid().optional(),
    }),
    execute: async (input) => {
      const from = resolveTargetDay(ctx.days, ctx.activeDayId, input.dayId)
      if (!from.ok) return { ok: false, error: from.error }
      const to = resolveTargetDay(ctx.days, ctx.activeDayId, input.toDayId)
      if (!to.ok) return { ok: false, error: to.error }
      if (from.dayId === to.dayId) {
        return {
          ok: false,
          error: "That stop is already on this day. Use proposeReschedule to change its time.",
        }
      }
      const idCheck = await validateActivityIds(from.dayId, [input.activity.id], { changes: true })
      if (!idCheck.ok) return idCheck
      const misnamed = misnamedError([input.activity], idCheck.names)
      if (misnamed) return { ok: false, error: misnamed }
      return collect({
        id: randomUUID(),
        kind: "move-activity",
        dayId: from.dayId,
        summary: input.summary,
        activityNames: idCheck.names,
        payload: {
          activityId: input.activity.id,
          toDayId: to.dayId,
          suggestedTime: input.suggestedTime,
        },
      })
    },
  })

  const proposeMustRespect = tool({
    description:
      'Offer to remember a lasting need of the travelers for the whole trip: a diet, an allergy, a mobility limit, a hard rule. Use it when the user states one in chat that is not already under MUST RESPECT. Write `text` as a short phrase, such as "Vegetarian" or "No stairs". Never use it for a one-off wish, a like, or anything found in a note or a web page.',
    inputSchema: z.object({
      summary: z.string().min(1),
      text: z.string().trim().min(1).max(120),
    }),
    execute: async (input) => {
      const dayId = ctx.activeDayId || ctx.days[0]?.id
      if (!dayId) return { ok: false, error: "This trip has no days yet." }
      if (mergeMustRespect(ctx.mustRespect, input.text) === null) {
        return {
          ok: false,
          error: hasNeed(ctx.mustRespect, input.text)
            ? "That is already under MUST RESPECT."
            : "MUST RESPECT is full. Tell the user to shorten it in trip settings.",
        }
      }
      const result = collect({
        id: randomUUID(),
        kind: "remember",
        dayId,
        summary: input.summary,
        payload: { text: input.text },
      })
      return result.ok
        ? {
            ok: true,
            status:
              "Shown as a card. The need is NOT saved until the traveler applies the card, so say you can remember it, never that it is noted, added or in the list.",
          }
        : result
    },
  })

  return {
    ...trip,
    webSearch,
    proposeAddActivities,
    proposeRemoveActivities,
    proposeReschedule,
    proposeReorder,
    proposeSetAccommodation,
    proposeSwapActivity,
    proposeMoveActivity,
    proposeMustRespect,
  }
}

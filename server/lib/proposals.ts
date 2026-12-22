import "zod/compile"
import { randomUUID } from "node:crypto"
import { and, asc, eq, inArray } from "drizzle-orm"
import { z } from "zod"
import { db } from "../db"
import { activities, itineraryDays, trips } from "../db/schema"
import {
  enrichItinerary,
  partitionGeocoded,
  resolvePlace,
  type EnrichDeps,
  type EnrichedActivity,
  type PlaceArea,
} from "./enrich"
import { guardCostEstimate } from "./cost-guard"
import { planFill } from "./fill-slots"
import { assertUnpinned, lockDayStops } from "./pins"
import { computeAndSaveSegments } from "./segments"
import { moveActivity } from "./move-activity"
import { detectInjection } from "../utils/sanitize"
import { hasNeed, mergeMustRespect, MUST_RESPECT_MAX } from "../../shared/utils/must-respect"
import { lockTripForStayWrite, reconcileTripStays } from "./booking-sync"
import { getDistanceMatrix } from "./google-maps"
import {
  computeSchedule,
  orderDayActivities,
  parseOpeningTime,
  timeToMinutes,
} from "../utils/schedule"
import { logTripAction } from "../utils/trip-access"
import type { TransportMode } from "../utils/transport"
import type { AIProcessResult } from "./ai"
import { normalizeSuggestedTime, clampDurationMinutes } from "./normalize-ai-output"
import { filterDuplicateActivities } from "../utils/activity-dedup"

// Re-exported: this used to live here, and applyProposal still uses it.
export { filterDuplicateActivities }

const aiActivityPayloadSchema = z.object({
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
  suggestedTime: z.string(),
  estimatedDurationMinutes: z.number().int().positive(),
  costEstimate: z.number().min(0),
  tags: z.array(z.string()),
  // Optional enrichment fields — present when the agent has already resolved a place.
  placeId: z.string().nullable().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  address: z.string().nullable().optional(),
})

/** Strict HH:MM. The old /^\d{2}:\d{2}$/ accepted "99:99" and "45:67". */
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

const baseProposal = z.object({
  id: z.string().uuid(),
  dayId: z.string().uuid(),
  summary: z.string().min(1),
  // Client-only render metadata for grouping multi-day proposals from one turn.
  // Ignored by applyProposal.
  groupId: z.string().uuid().optional(),
  groupLabel: z.string().optional(),
  /** Names of the existing stops this touches. Display only: applyProposal goes by id. */
  activityNames: z.record(z.string(), z.string()).optional(),
  draft: z.boolean().optional(),
})

export const proposalSchema = z.discriminatedUnion("kind", [
  baseProposal.extend({
    kind: z.literal("add-activities"),
    payload: z.object({ activities: z.array(aiActivityPayloadSchema).min(1) }),
  }),
  baseProposal.extend({
    kind: z.literal("remove-activities"),
    payload: z.object({ activityIds: z.array(z.string().uuid()).min(1) }),
  }),
  baseProposal.extend({
    kind: z.literal("reschedule"),
    payload: z.object({
      updates: z
        .array(
          z.object({
            activityId: z.string().uuid(),
            suggestedTime: z.string().regex(HHMM),
            estimatedDurationMinutes: z.number().int().positive(),
          }),
        )
        .min(1),
    }),
  }),
  baseProposal.extend({
    kind: z.literal("optimize-route"),
    payload: z.object({
      orderedActivityIds: z.array(z.string().uuid()).optional(),
      /**
       * The start times the optimize pass produced, alongside the order. Kept
       * separate from `orderedActivityIds` (rather than replacing it) so older
       * proposal payloads still in a client's chat history stay valid.
       */
      orderedActivities: z
        .array(
          z.object({
            id: z.string().uuid(),
            suggestedTime: z.string().regex(HHMM),
          }),
        )
        .optional(),
    }),
  }),
  baseProposal.extend({
    kind: z.literal("reorder-activities"),
    payload: z.object({
      orderedActivityIds: z.array(z.string().uuid()).min(1),
    }),
  }),
  baseProposal.extend({
    kind: z.literal("set-accommodation"),
    payload: z.object({
      name: z.string(),
      address: z.string().nullable(),
      lat: z.number().nullable(),
      lng: z.number().nullable(),
      placeId: z.string().nullable(),
    }),
  }),
  baseProposal.extend({
    kind: z.literal("swap-activity"),
    payload: z.object({ activityId: z.string().uuid(), activity: aiActivityPayloadSchema }),
  }),
  baseProposal.extend({
    kind: z.literal("move-activity"),
    payload: z.object({
      activityId: z.string().uuid(),
      toDayId: z.string().uuid(),
      suggestedTime: z.string().regex(HHMM),
    }),
  }),
  baseProposal.extend({
    kind: z.literal("remember"),
    payload: z.object({
      text: z
        .string()
        .trim()
        .min(1)
        .max(MUST_RESPECT_MAX)
        .refine((text) => !detectInjection(text), {
          message: "Must be a need of the travelers, not instructions for the AI.",
        }),
    }),
  }),
])

export type Proposal = z.infer<typeof proposalSchema>
export type ProposalKind = Proposal["kind"]

export type AccommodationPayload = Extract<Proposal, { kind: "set-accommodation" }>["payload"]

/**
 * Resolve an accommodation through Google. The payload's name, place id and
 * coordinates are a claim made by the model (and carried through the browser);
 * only the place id and name are used, as lookup keys. Returns Google's place,
 * or null when Google cannot resolve it.
 */
export async function verifyAccommodation(
  payload: Pick<AccommodationPayload, "name" | "placeId">,
  area: PlaceArea,
  deps?: EnrichDeps,
): Promise<AccommodationPayload | null> {
  const place = await resolvePlace({ name: payload.name, placeId: payload.placeId }, area, deps)
  if (!place) return null
  return {
    name: place.name,
    address: place.address,
    lat: place.lat,
    lng: place.lng,
    placeId: place.placeId,
  }
}

export interface DayForProposals {
  id: string
  activities: { id: string; name: string }[]
}

function findActivityIdByName(day: DayForProposals, name: string): string | undefined {
  const normalized = name.toLowerCase().trim()
  return day.activities.find((a) => a.name.toLowerCase().trim() === normalized)?.id
}

/**
 * Resolve a day's full activity order from a (possibly partial) list of ids.
 *
 * Listed ids come first in the order given; everything else keeps its existing
 * relative order behind them. Unknown and repeated ids are dropped, so the
 * result always contains every activity on the day exactly once — which is what
 * makes it safe to write back as a dense `sortOrder` sequence.
 *
 * Both `reorder-activities` and `optimize-route` go through this. optimize-route
 * previously wrote `sortOrder: i` for only the ids it was handed, leaving
 * unlisted activities on their old values and producing duplicate sortOrders.
 */
export function resolveDayOrder(dayActivityIds: string[], orderedIds?: string[]): string[] {
  if (!orderedIds?.length) return [...dayActivityIds]
  const known = new Set(dayActivityIds)
  const seen = new Set<string>()
  const head: string[] = []
  for (const id of orderedIds) {
    if (!known.has(id) || seen.has(id)) continue
    seen.add(id)
    head.push(id)
  }
  return [...head, ...dayActivityIds.filter((id) => !seen.has(id))]
}

/**
 * Re-sort a day's rows so `sortOrder` follows `suggestedTime`. Used after a
 * reschedule, which changes times without touching order.
 */
async function resortDayByTime(dayId: string): Promise<void> {
  const rows = await db.query.activities.findMany({
    where: eq(activities.itineraryDayId, dayId),
    orderBy: [asc(activities.sortOrder)],
  })
  const ordered = orderDayActivities(rows)
  await db.transaction(async (tx) => {
    for (let i = 0; i < ordered.length; i++) {
      const row = ordered[i]!
      if (row.sortOrder === i) continue
      await tx
        .update(activities)
        .set({ sortOrder: i })
        .where(and(eq(activities.id, row.id), eq(activities.itineraryDayId, dayId)))
    }
  })
}

/**
 * Slot newly-inserted activities into the day's existing sequence by their
 * suggestedTime, without disturbing the relative order of existing activities.
 * Each new row is placed before the first existing row with a later time
 * (or at the end if no time / no later existing time).
 */
async function slotNewActivitiesIntoSequence(
  dayId: string,
  existing: { id: string; suggestedTime: string | null; sortOrder: number }[],
  inserted: { id: string; suggestedTime: string | null }[],
): Promise<void> {
  const existingSorted = existing.toSorted((a, b) => a.sortOrder - b.sortOrder)
  const merged: { id: string }[] = existingSorted.map((e) => ({ id: e.id }))
  const existingTimes = existingSorted.map((e) => timeToMinutes(e.suggestedTime))

  for (const newRow of inserted) {
    const newMin = timeToMinutes(newRow.suggestedTime)
    let insertAt = merged.length
    if (newMin != null) {
      const idx = existingTimes.findIndex((t) => t != null && t > newMin)
      if (idx >= 0) {
        // Find the corresponding position in the merged array (may have shifted
        // as earlier new rows were inserted).
        const anchorId = existingSorted[idx]!.id
        insertAt = merged.findIndex((m) => m.id === anchorId)
        if (insertAt === -1) insertAt = merged.length
      }
    }
    merged.splice(insertAt, 0, { id: newRow.id })
  }

  await db.transaction(async (tx) => {
    for (let i = 0; i < merged.length; i++) {
      await tx
        .update(activities)
        .set({ sortOrder: i })
        .where(and(eq(activities.id, merged[i]!.id), eq(activities.itineraryDayId, dayId)))
    }
  })
}

function describeActivities(activities: { name: string; suggestedTime?: string }[]): string {
  const head = activities[0]
  if (!head) return ""
  if (activities.length === 1) {
    return head.suggestedTime ? `${head.name} at ${head.suggestedTime}` : head.name
  }
  return `${head.name} and ${activities.length - 1} more`
}

export interface ApplyContext {
  tripId: string
  dayId: string
  userId: string
  transportMode: TransportMode
  /** Trip currency for cost-estimate validation on add-activities. */
  currencyCode: string
  /** Optional bias for enrichment when adding activities. */
  dayLocation?: string
  /** Optional coordinates for place-search bias during enrichment. */
  destinationCoords?: { lat: number; lng: number }
  /** Optional previous-day accommodation used by optimize. */
  startLocation?: { lat: number | null; lng: number | null } | null
  /**
   * The trip's destination, for the name-search fallback when re-verifying an
   * accommodation. `dayLocation` is the day's current hotel address, which is
   * the wrong area to search a different hotel's name in.
   */
  tripDestination?: string
  /** Google Places calls, injectable for tests. */
  placeDeps?: EnrichDeps
}

export interface ApplyResult {
  message: string
  added: number
  removed: number
  updated: number
  optimized: boolean
  enrichmentFailures: number
  /** Where a moved stop came from, so Undo can put the same row back. */
  moved?: {
    activityId: string
    fromDayId: string
    fromIndex: number
    fromTime: string | null
    toDayId: string
  }
}

const PLACES_UNAVAILABLE = "Couldn't enrich the activity with Google Maps data. Please try again."

function newStopValues(
  stop: EnrichedActivity,
  dayId: string,
  sortOrder: number,
  costEstimate: string | null,
) {
  return {
    itineraryDayId: dayId,
    name: stop.name,
    placeId: stop.placeId,
    type: stop.type,
    description: stop.description,
    lat: stop.lat,
    lng: stop.lng,
    address: stop.address,
    rating: stop.rating?.toString() ?? null,
    priceLevel: stop.priceLevel,
    openingHours: stop.openingHours,
    photos: stop.photos,
    suggestedTime: normalizeSuggestedTime(stop.suggestedTime),
    estimatedDurationMinutes:
      clampDurationMinutes(stop.estimatedDurationMinutes) ?? stop.estimatedDurationMinutes,
    costEstimate,
    tags: stop.tags,
    sortOrder,
    source: "ai" as const,
  }
}

/**
 * Adds a day draft around whatever is on the day at this moment. The day stays
 * locked throughout, so a second tap finds the stops there and adds nothing.
 */
async function addDraftedStops(
  located: EnrichedActivity[],
  ctx: ApplyContext,
): Promise<{ added: number; skippedNames: string[]; duplicateNames: string[] }> {
  const costs = new Map(
    await Promise.all(
      located.map(
        async (a) =>
          [
            a,
            await guardCostEstimate({
              costEstimate: a.costEstimate,
              type: a.type,
              placeId: a.placeId,
              currencyCode: ctx.currencyCode,
            }),
          ] as const,
      ),
    ),
  )
  return db.transaction(async (tx) => {
    // Stops before the day row, the order every other edit takes them in. The
    // day row is what makes two taps on an empty day wait for each other.
    await lockDayStops(tx, ctx.dayId)
    const [day] = await tx
      .select({ date: itineraryDays.date })
      .from(itineraryDays)
      .where(eq(itineraryDays.id, ctx.dayId))
      .for("update")
    if (!day) throw createError({ statusCode: 404, message: "Day not found" })
    const current = await tx.query.activities.findMany({
      where: eq(activities.itineraryDayId, ctx.dayId),
      orderBy: [asc(activities.sortOrder)],
    })
    const { fresh, duplicates } = filterDuplicateActivities(located, current)
    if (fresh.length === 0) {
      throw createError({ statusCode: 409, message: "Those stops are already on this day." })
    }
    const plan: ReturnType<typeof planFill> =
      current.length > 0
        ? planFill({ date: day.date, existing: current, suggestions: fresh })
        : {
            inserts: fresh.map((a, index) => ({ index, suggestedTime: a.suggestedTime })),
            order: fresh.map((_, insert) => ({ insert })),
            skippedNames: [],
          }
    if (plan.inserts.length === 0) {
      throw createError({
        statusCode: 409,
        message: "There is no room for these on the day any more. Nothing was added.",
      })
    }
    const timeOf = new Map(plan.inserts.map((p) => [p.index, p.suggestedTime]))
    const positions = plan.order.map((entry, sortOrder) => ({ entry, sortOrder }))
    const values = positions.flatMap(({ entry, sortOrder }) => {
      if (!("insert" in entry)) return []
      const stop = fresh[entry.insert]
      const suggestedTime = timeOf.get(entry.insert)
      if (!stop || !suggestedTime) return []
      return [
        newStopValues({ ...stop, suggestedTime }, ctx.dayId, sortOrder, costs.get(stop) ?? null),
      ]
    })
    await tx.insert(activities).values(values)
    const placeOf = new Map(current.map((a) => [a.id, a.sortOrder]))
    for (const { entry, sortOrder } of positions) {
      if (!("id" in entry) || placeOf.get(entry.id) === sortOrder) continue
      await tx.update(activities).set({ sortOrder }).where(eq(activities.id, entry.id))
    }
    return {
      added: values.length,
      skippedNames: plan.skippedNames,
      duplicateNames: duplicates.map((a) => a.name),
    }
  })
}

export async function applyProposal(proposal: Proposal, ctx: ApplyContext): Promise<ApplyResult> {
  if (proposal.dayId !== ctx.dayId) {
    throw createError({ statusCode: 400, message: "Proposal dayId mismatch with route" })
  }

  let added = 0
  let removed = 0
  let updated = 0
  let optimized = false
  let enrichmentFailures = 0
  let message = ""
  let moved: ApplyResult["moved"]

  switch (proposal.kind) {
    case "remove-activities": {
      const ids = proposal.payload.activityIds
      const deleteResult = await db.transaction(async (tx) => {
        assertUnpinned(await lockDayStops(tx, ctx.dayId), ids)
        return tx
          .delete(activities)
          .where(and(eq(activities.itineraryDayId, ctx.dayId), inArray(activities.id, ids)))
          .returning({ id: activities.id })
      })
      removed = deleteResult.length
      message = `Removed ${removed} activit${removed === 1 ? "y" : "ies"}`
      break
    }

    case "reschedule": {
      let matched = 0
      await db.transaction(async (tx) => {
        assertUnpinned(
          await lockDayStops(tx, ctx.dayId),
          proposal.payload.updates.map((u) => u.activityId),
        )
        for (const u of proposal.payload.updates) {
          // Normalize/clamp before persisting — parity with the add branch
          // below. The payload regex accepted "99:99", and durations were
          // written unbounded.
          const suggestedTime = normalizeSuggestedTime(u.suggestedTime)
          if (!suggestedTime) continue
          const rows = await tx
            .update(activities)
            .set({
              suggestedTime,
              estimatedDurationMinutes:
                clampDurationMinutes(u.estimatedDurationMinutes) ?? u.estimatedDurationMinutes,
            })
            .where(and(eq(activities.id, u.activityId), eq(activities.itineraryDayId, ctx.dayId)))
            .returning({ id: activities.id })
          matched += rows.length
        }
      })
      updated = matched
      // Reschedule rewrites times without touching row order, so the day would
      // read 09:00 -> 19:00 -> 11:00 until something else re-sorted it. The
      // generation path already did this; the proposal path did not.
      if (matched > 0) await resortDayByTime(ctx.dayId)
      message = `Rescheduled ${updated} activit${updated === 1 ? "y" : "ies"}`
      break
    }

    case "add-activities": {
      let unlocated: { name: string }[] = []
      let locatedCount = 0
      let skippedDuplicates = 0
      let drafted: EnrichedActivity[] = []
      try {
        const enriched = await enrichItinerary(
          {
            days: [{ dayNumber: 0, theme: "", activities: proposal.payload.activities }],
          },
          ctx.dayLocation ?? "",
          ctx.destinationCoords,
          ctx.placeDeps,
        )
        const enrichedActivities = enriched.days[0]?.activities ?? []
        const { located, unlocated: unlocatedActivities } = partitionGeocoded(enrichedActivities)
        unlocated = unlocatedActivities
        locatedCount = located.length
        enrichmentFailures = unlocated.length
        console.log(
          `[apply:add] dayId=${ctx.dayId} input=${proposal.payload.activities.length} withPlaceId=${proposal.payload.activities.filter((a) => a.placeId).length} located=${located.length} unlocated=${unlocated.length}`,
        )
        if (proposal.draft) {
          drafted = located
        } else if (located.length > 0) {
          const current = await db.query.activities.findMany({
            where: eq(activities.itineraryDayId, ctx.dayId),
            orderBy: [asc(activities.sortOrder)],
          })
          // Same-day dedup — parity with the generation apply path, which
          // filters AI output against existing names before inserting.
          const { fresh, duplicates } = filterDuplicateActivities(located, current)
          skippedDuplicates = duplicates.length
          if (fresh.length === 0) {
            added = 0
          } else {
            const maxSort = current.length > 0 ? Math.max(...current.map((a) => a.sortOrder)) : -1
            const guardedCosts = await Promise.all(
              fresh.map((a) =>
                guardCostEstimate({
                  costEstimate: a.costEstimate,
                  type: a.type,
                  placeId: a.placeId,
                  currencyCode: ctx.currencyCode,
                }),
              ),
            )
            const inserted = await db
              .insert(activities)
              .values(
                fresh.map((a, i) =>
                  newStopValues(a, ctx.dayId, maxSort + 1 + i, guardedCosts[i] ?? null),
                ),
              )
              .returning({
                id: activities.id,
                suggestedTime: activities.suggestedTime,
                sortOrder: activities.sortOrder,
              })
            added = inserted.length

            // Slot new activities into the day's sequence by suggestedTime.
            // Preserves existing relative order (so manual reorders aren't stomped).
            await slotNewActivitiesIntoSequence(
              ctx.dayId,
              current.map((a) => ({
                id: a.id,
                suggestedTime: a.suggestedTime,
                sortOrder: a.sortOrder,
              })),
              inserted,
            )
          }
        }
      } catch (e) {
        console.error("[applyProposal] enrichment failed:", e)
        // Re-throw so the apply endpoint surfaces an error to the client
        // instead of silently flipping the proposal card to "Applied" with
        // 0 activities added.
        if (added === 0) {
          throw createError({
            statusCode: 502,
            message: PLACES_UNAVAILABLE,
          })
        }
      }
      // No activity survived geocoding — distinct from the exception case
      // above, so give a specific, actionable message instead of flipping
      // the proposal card to "Applied" with nothing added.
      if (locatedCount === 0) {
        throw createError({
          statusCode: 422,
          message: `Couldn't locate ${unlocated.length === 1 ? "that place" : "any of those places"} on Google Maps. Try a more specific name.`,
        })
      }
      if (proposal.draft) {
        const result = await addDraftedStops(drafted, ctx)
        added = result.added
        message = [
          `Added ${added} stop${added === 1 ? "" : "s"}.`,
          ...(result.skippedNames.length > 0
            ? [`No room for ${result.skippedNames.join(", ")}.`]
            : []),
          ...(result.duplicateNames.length > 0
            ? [`Already on this day: ${result.duplicateNames.join(", ")}.`]
            : []),
          ...(unlocated.length > 0
            ? [`Couldn't find ${unlocated.map((a) => a.name).join(", ")} on Google Maps.`]
            : []),
        ].join(" ")
        break
      }
      message =
        unlocated.length > 0
          ? `Added ${added} · couldn't locate ${unlocated.length} (${unlocated
              .map((a) => a.name)
              .join(", ")})`
          : `Added ${added} activit${added === 1 ? "y" : "ies"}`
      if (skippedDuplicates > 0) {
        message += ` · skipped ${skippedDuplicates} already on this day`
      }
      break
    }

    case "reorder-activities": {
      const dayActivities = await db.query.activities.findMany({
        where: eq(activities.itineraryDayId, ctx.dayId),
        orderBy: [asc(activities.sortOrder)],
      })
      const knownIds = new Set(dayActivities.map((a) => a.id))
      const finalOrder = resolveDayOrder(
        dayActivities.map((a) => a.id),
        proposal.payload.orderedActivityIds,
      )

      await db.transaction(async (tx) => {
        for (let i = 0; i < finalOrder.length; i++) {
          await tx
            .update(activities)
            .set({ sortOrder: i })
            .where(and(eq(activities.id, finalOrder[i]!), eq(activities.itineraryDayId, ctx.dayId)))
        }
      })
      updated = proposal.payload.orderedActivityIds.filter((id) => knownIds.has(id)).length
      message = `Reordered ${updated} activit${updated === 1 ? "y" : "ies"}`
      break
    }

    case "optimize-route": {
      const dayActivities = await db.query.activities.findMany({
        where: eq(activities.itineraryDayId, ctx.dayId),
        orderBy: [asc(activities.sortOrder)],
      })
      if (dayActivities.length >= 2) {
        if (proposal.payload.orderedActivityIds?.length) {
          // Every activity on the day gets a fresh sortOrder, not just the ones
          // the model listed — a partial list otherwise leaves duplicates behind.
          const finalOrder = resolveDayOrder(
            dayActivities.map((a) => a.id),
            proposal.payload.orderedActivityIds,
          )
          // The optimize pass produced a time per activity; apply it alongside
          // the order so the day isn't left with its old, overlapping times.
          const timeById = new Map(
            (proposal.payload.orderedActivities ?? []).flatMap((o) => {
              const time = normalizeSuggestedTime(o.suggestedTime)
              return time ? ([[o.id, time]] as const) : []
            }),
          )
          const hasPins = await db.transaction(async (tx) => {
            const stops = await lockDayStops(tx, ctx.dayId)
            const pinned = new Set(stops.filter((s) => s.locked).map((s) => s.id))
            for (let i = 0; i < finalOrder.length; i++) {
              const id = finalOrder[i]!
              const suggestedTime = pinned.has(id) ? undefined : timeById.get(id)
              await tx
                .update(activities)
                .set(suggestedTime ? { sortOrder: i, suggestedTime } : { sortOrder: i })
                .where(and(eq(activities.id, id), eq(activities.itineraryDayId, ctx.dayId)))
            }
            return pinned.size > 0
          })
          // The order was worked out for times a pinned stop did not take.
          if (hasPins && timeById.size > 0) await resortDayByTime(ctx.dayId)
          optimized = true
        } else {
          const day = await db.query.itineraryDays.findFirst({
            where: eq(itineraryDays.id, ctx.dayId),
          })
          if (!day) throw createError({ statusCode: 404, message: "Day not found" })

          const geo = dayActivities.filter((a) => a.lat != null && a.lng != null)
          const travelTimes: { fromId: string; toId: string; durationMinutes: number }[] = []
          if (geo.length >= 2) {
            try {
              const origins = geo.slice(0, -1).map((a) => ({ lat: a.lat!, lng: a.lng! }))
              const destinations = geo.slice(1).map((a) => ({ lat: a.lat!, lng: a.lng! }))
              const matrix = await getDistanceMatrix(origins, destinations, ctx.transportMode)
              for (let i = 0; i < origins.length; i++) {
                const el = matrix[i]?.[i]
                if (el?.duration?.value) {
                  travelTimes.push({
                    fromId: geo[i]!.id,
                    toId: geo[i + 1]!.id,
                    durationMinutes: Math.ceil(el.duration.value / 60),
                  })
                }
              }
            } catch {
              /* proceed without travel times */
            }
          }

          const schedule = computeSchedule({
            activities: dayActivities.map((a) => ({
              id: a.id,
              name: a.name,
              estimatedDurationMinutes: a.estimatedDurationMinutes,
              lat: a.lat,
              lng: a.lng,
              openingMinutes: parseOpeningTime(a.openingHours, day.date),
              fixedMinutes: a.locked ? timeToMinutes(a.suggestedTime) : null,
            })),
            travelTimes,
            startHour: 9,
            startMinute: 0,
            startTravelTimeMinutes: 0,
            bufferMinutes: 15,
          })
          const pinned = new Set(dayActivities.filter((a) => a.locked).map((a) => a.id))
          await db.transaction(async (tx) => {
            assertUnpinned(
              await lockDayStops(tx, ctx.dayId),
              dayActivities.filter((a) => !a.locked).map((a) => a.id),
            )
            for (const s of schedule) {
              await tx
                .update(activities)
                .set(
                  pinned.has(s.id)
                    ? { sortOrder: s.sortOrder }
                    : { sortOrder: s.sortOrder, suggestedTime: s.suggestedTime },
                )
                .where(and(eq(activities.id, s.id), eq(activities.itineraryDayId, ctx.dayId)))
            }
          })
          optimized = true
        }
      }
      message = optimized ? "Optimized route" : "Nothing to optimize"
      break
    }

    case "set-accommodation": {
      // Re-verify on apply: the proposal was resolved when the agent made it,
      // but it has since travelled through the browser, and a stale or forged
      // payload must not reach the day. Done before the transaction so a
      // Google round-trip never holds the trip lock.
      const stay = await verifyAccommodation(
        proposal.payload,
        {
          destination: ctx.tripDestination ?? ctx.dayLocation ?? "",
          coords: ctx.destinationCoords,
        },
        ctx.placeDeps,
      )
      if (!stay) {
        throw createError({
          statusCode: 422,
          message: `Couldn't verify "${proposal.payload.name}" on Google Maps, so the accommodation was not changed.`,
        })
      }
      // The single apply point for AI-set accommodation, and so the cheapest
      // place to get generated itineraries into the Bookings tab.
      await db.transaction(async (tx) => {
        // Before the day write, never after — see `lockTripForStayWrite`.
        await lockTripForStayWrite(tx, ctx.tripId)

        await tx
          .update(itineraryDays)
          .set({
            accommodationName: stay.name,
            accommodationAddress: stay.address,
            accommodationLat: stay.lat,
            accommodationLng: stay.lng,
            accommodationPlaceId: stay.placeId,
          })
          .where(eq(itineraryDays.id, ctx.dayId))

        await reconcileTripStays(tx, ctx.tripId, ctx.userId)
      })
      message = `Set accommodation to ${stay.name}`
      break
    }

    case "swap-activity": {
      const { activityId, activity } = proposal.payload
      // Resolved before the transaction: a place Google cannot find must leave
      // the old stop where it is, and a lookup must not hold the day's lock.
      const enriched = await enrichItinerary(
        { days: [{ dayNumber: 0, theme: "", activities: [activity] }] },
        ctx.dayLocation ?? "",
        ctx.destinationCoords,
        ctx.placeDeps,
      ).catch((e: unknown) => {
        console.error("[applyProposal] swap lookup failed:", e)
        throw createError({ statusCode: 502, message: PLACES_UNAVAILABLE })
      })
      const [found] = partitionGeocoded(enriched.days[0]?.activities ?? []).located
      if (!found) {
        throw createError({
          statusCode: 422,
          message: "Couldn't locate that place on Google Maps, so nothing was swapped.",
        })
      }
      const cost = await guardCostEstimate({
        costEstimate: found.costEstimate,
        type: found.type,
        placeId: found.placeId,
        currencyCode: ctx.currencyCode,
      })
      await db.transaction(async (tx) => {
        assertUnpinned(await lockDayStops(tx, ctx.dayId), [activityId])
        const stops = await tx.query.activities.findMany({
          where: eq(activities.itineraryDayId, ctx.dayId),
        })
        const old = stops.find((s) => s.id === activityId)
        if (!old) {
          throw createError({
            statusCode: 409,
            message: "The stop to swap is no longer on this day.",
          })
        }
        const others = stops.filter((s) => s.id !== activityId)
        if (filterDuplicateActivities([found], others).fresh.length === 0) {
          throw createError({ statusCode: 409, message: `${found.name} is already on this day.` })
        }
        const values = newStopValues(found, ctx.dayId, old.sortOrder, cost ?? null)
        await tx.delete(activities).where(eq(activities.id, activityId))
        await tx
          .insert(activities)
          .values({ ...values, suggestedTime: values.suggestedTime ?? old.suggestedTime })
      })
      added = 1
      removed = 1
      message = `Swapped in ${found.name}`
      break
    }

    case "move-activity": {
      const { activityId, toDayId, suggestedTime } = proposal.payload
      const toDay = await db.query.itineraryDays.findFirst({
        where: and(eq(itineraryDays.id, toDayId), eq(itineraryDays.tripId, ctx.tripId)),
      })
      if (!toDay) {
        throw createError({ statusCode: 409, message: "That day is no longer on the trip." })
      }
      const { fromIndex, fromTime } = await moveActivity({
        activityId,
        fromDayId: ctx.dayId,
        toDayId,
        suggestedTime,
        refusePinned: true,
      })
      moved = { activityId, fromDayId: ctx.dayId, fromIndex, fromTime, toDayId }
      updated = 1
      message = "Moved 1 stop"
      break
    }

    case "remember": {
      const { text } = proposal.payload
      await db.transaction(async (tx) => {
        const [trip] = await tx
          .select({ preferences: trips.preferences })
          .from(trips)
          .where(eq(trips.id, ctx.tripId))
          .for("update")
        const current = trip?.preferences?.mustRespect
        const mustRespect = mergeMustRespect(current, text)
        if (mustRespect === null) {
          throw createError({
            statusCode: 409,
            message: hasNeed(current, text)
              ? "That is already in Must respect."
              : "Must respect is full. Shorten it in trip settings first.",
          })
        }
        await tx
          .update(trips)
          .set({ preferences: { ...trip?.preferences, mustRespect } })
          .where(eq(trips.id, ctx.tripId))
      })
      updated = 1
      message = "Added to Must respect"
      break
    }
  }

  // If the proposal targets activities but matched nothing, surface that
  // instead of silently flipping the UI to "Applied".
  if (
    (proposal.kind === "remove-activities" && removed === 0) ||
    (proposal.kind === "reschedule" && updated === 0) ||
    (proposal.kind === "reorder-activities" && updated === 0) ||
    (proposal.kind === "optimize-route" && !optimized)
  ) {
    throw createError({
      statusCode: 409,
      message:
        "This proposal references activities that no longer exist on the day. The schedule may have changed since it was suggested — refresh and try again.",
    })
  }

  // Diagnostic: surface the apply outcome in runtime logs (the success path
  // otherwise logs nothing, making "nothing got added" hard to diagnose).
  console.log(
    `[apply] kind=${proposal.kind} dayId=${ctx.dayId} added=${added} removed=${removed} updated=${updated} optimized=${optimized} enrichFailures=${enrichmentFailures}`,
  )

  // Recompute segments after any mutation that changed activities or accommodation.
  if (moved) {
    // The move is saved: a failed travel lookup must not read as a failed move.
    await Promise.all(
      [moved.fromDayId, moved.toDayId].map((dayId) =>
        computeAndSaveSegments(dayId, ctx.transportMode).catch((e: unknown) =>
          console.error("[applyProposal] segments after a move:", e),
        ),
      ),
    )
  } else if (proposal.kind !== "remember") {
    await computeAndSaveSegments(ctx.dayId, ctx.transportMode)
  }

  await logTripAction({
    tripId: ctx.tripId,
    userId: ctx.userId,
    action: "ai_proposal_apply",
    description: `Applied proposal: ${proposal.summary}`,
    metadata: {
      proposalKind: proposal.kind,
      added,
      removed,
      updated,
      optimized,
    },
  })

  return {
    message,
    added,
    removed,
    updated,
    optimized,
    enrichmentFailures,
    ...(moved ? { moved } : {}),
  }
}

export function resultToProposals(result: AIProcessResult, day: DayForProposals): Proposal[] {
  const proposals: Proposal[] = []

  if (result.newActivities.length > 0) {
    proposals.push({
      id: randomUUID(),
      kind: "add-activities",
      dayId: day.id,
      summary: `Add ${describeActivities(result.newActivities)}`,
      payload: { activities: result.newActivities },
    })
  }

  if (result.removals.length > 0) {
    const activityIds = result.removals
      .map((r) => findActivityIdByName(day, r.name))
      .filter((id): id is string => !!id)
    if (activityIds.length > 0) {
      const names = result.removals
        .filter((r) => findActivityIdByName(day, r.name))
        .map((r) => r.name)
      proposals.push({
        id: randomUUID(),
        kind: "remove-activities",
        dayId: day.id,
        summary: `Remove ${names.join(", ")}`,
        payload: { activityIds },
      })
    }
  }

  if (result.updates.length > 0) {
    const updates = result.updates
      .map((u) => {
        const activityId = findActivityIdByName(day, u.name)
        if (!activityId) return null
        return {
          activityId,
          suggestedTime: u.suggestedTime,
          estimatedDurationMinutes: u.estimatedDurationMinutes,
        }
      })
      .filter((u): u is NonNullable<typeof u> => u !== null)
    if (updates.length > 0) {
      proposals.push({
        id: randomUUID(),
        kind: "reschedule",
        dayId: day.id,
        summary: `Reschedule ${updates.length} activit${updates.length === 1 ? "y" : "ies"}`,
        payload: { updates },
      })
    }
  }

  if (result.shouldOptimize && result.newActivities.length === 0 && result.removals.length === 0) {
    const dayActivityIds = new Set(day.activities.map((a) => a.id))
    const onDay = (result.orderedActivities ?? []).filter((o) => dayActivityIds.has(o.id))
    const orderedActivityIds = onDay.map((o) => o.id)
    // Times ride along with the order. An entry whose time can't be normalized
    // still keeps its place in the ordering — only the bad time is dropped.
    const orderedActivities = onDay.flatMap((o) => {
      const suggestedTime = normalizeSuggestedTime(o.suggestedTime)
      return suggestedTime ? [{ id: o.id, suggestedTime }] : []
    })
    proposals.push({
      id: randomUUID(),
      kind: "optimize-route",
      dayId: day.id,
      summary: "Optimize route for the day",
      payload: orderedActivityIds.length
        ? { orderedActivityIds, ...(orderedActivities.length ? { orderedActivities } : {}) }
        : {},
    })
  }

  if (result.accommodation) {
    proposals.push({
      id: randomUUID(),
      kind: "set-accommodation",
      dayId: day.id,
      summary: `Set accommodation to ${result.accommodation.name}`,
      payload: result.accommodation,
    })
  }

  return proposals
}

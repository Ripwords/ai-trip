import "zod/compile"
import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "../../../../../db"
import { trips, itineraryDays, tripIdeas } from "../../../../../db/schema"
import { dayIdParamsSchema } from "../../../../../utils/schemas"
import {
  processUserRequest,
  resolveStayContext,
  type FlightPromptInput,
} from "../../../../../lib/ai"
import { loadDayNotes } from "../../../../../lib/day-notes"
import { draftStops } from "../../../../../lib/draft-stops"
import { draftedStops } from "../../../../../lib/drafted-stops"
import { getTripFlightsForUser } from "../../../../../lib/trip-flights"
import { loadPartySize } from "../../../../../lib/trips"
import { enrichItinerary } from "../../../../../lib/enrich"
import { getDistanceMatrix } from "../../../../../lib/google-maps"
import { loadChatHistory, persistDraft } from "../../../../../lib/trip-chat"
import { sanitizePromptInput } from "../../../../../utils/sanitize"
import { countryByAlpha2 } from "#shared/utils/countries"
import { normalizeTransportMode } from "../../../../../utils/transport"
import { refundAiCredit, chargeExtraAiCredits, getAiUsage } from "../../../../../utils/ai-limits"
import { thinkingAvailable } from "../../../../../lib/ai-config"
import {
  THINKING_CREDIT_MULTIPLIER,
  chargedSoFar,
  canAffordThinking,
  GENERATION_MODEL_BUDGET_MS,
} from "../../../../../utils/ai-credit-cost"
import { withTimeout } from "../../../../../lib/retry"
import { beginRunDay, endRunDay } from "../../../../../lib/generation-run"
import { generationRunStore } from "../../../../../lib/generation-run-store"

const aiBodySchema = z.object({
  prompt: z.string().min(1).max(2000),
  intent: z.literal("fill_gaps"),
  /**
   * Set by the full-itinerary flow. Binds this call to one day of a durable
   * generation run so a resumed run never charges twice for the same day.
   */
  runId: z.string().uuid().optional(),
  /**
   * Traveler opted into deeper reasoning for this request. Untrusted: the
   * handler ANDs it with thinkingAvailable() before it can affect the model
   * OR the price. Defaults false so the full-itinerary loop — which generates
   * every day and would otherwise cost 3x per day — is never silently upgraded.
   */
  thinking: z.boolean().optional().default(false),
})

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { id, dayId } = await getValidatedRouterParams(event, dayIdParamsSchema.parse)
  const {
    prompt: rawPrompt,
    intent,
    runId,
    thinking: thinkingRequested,
  } = await readValidatedBody(event, aiBodySchema.parse)

  // Resolve ONCE, here, and use this everywhere below. A request that asks for
  // thinking while the Gemini fallback is active would otherwise be charged 3x
  // for a call that provably never reasoned.
  let thinking = thinkingRequested && thinkingAvailable()
  if (thinking) {
    // tryConsumeAiCredit gates on ONE credit, and the remaining
    // THINKING_CREDIT_MULTIPLIER-1 are charged afterwards with no limit check —
    // so a traveler at 99/100 could finish a thinking generation at 102/100.
    // Check the full price up front instead. Only read the ledger when thinking
    // was actually requested; the normal path should not pay for this query.
    const { remaining } = await getAiUsage(session.user.id)
    if (!canAffordThinking(remaining, THINKING_CREDIT_MULTIPLIER)) {
      // Downgrade rather than 429: the traveler still gets their itinerary, at
      // the normal price. Refusing outright would spend their last credits on
      // an error instead of a day plan.
      console.info(
        "[ai.post] thinking downgraded — %d credits left, needs %d",
        remaining,
        THINKING_CREDIT_MULTIPLIER,
      )
      thinking = false
    }
  }
  const creditsCharged = thinking ? THINKING_CREDIT_MULTIPLIER : 1

  // Sanitize before consuming: this is pure string validation, so a rejection
  // here must never cost the traveler a credit. (Phase 3 added a refund here
  // because the consume used to come first; moving the consume below every
  // validation makes that refund unnecessary rather than merely correct.)
  const prompt = sanitizePromptInput(rawPrompt)
  if (!prompt) {
    throw createError({
      statusCode: 400,
      message:
        "Your prompt contains disallowed content. Please describe your travel preferences only.",
    })
  }

  // Verify trip access (owner or editor can use AI)
  await requireTripAccess(id, session.user.id, ["owner", "editor"])

  const trip = await db.query.trips.findFirst({
    where: eq(trips.id, id),
  })

  if (!trip) {
    throw createError({ statusCode: 404, message: "Trip not found" })
  }

  // Get the day with activities
  const day = await db.query.itineraryDays.findFirst({
    where: and(eq(itineraryDays.id, dayId), eq(itineraryDays.tripId, id)),
    with: {
      activities: {
        orderBy: (activities, { asc }) => [asc(activities.sortOrder)],
      },
    },
  })

  if (!day) {
    throw createError({ statusCode: 404, message: "Day not found" })
  }

  // ── Generation-run bookkeeping ─────────────────────────────────────
  //
  // The claim comes BEFORE tryConsumeAiCredit on purpose: that ordering is the
  // whole reason a resumed run cannot double-charge. If this day was already
  // generated by this run, or another attempt is mid-flight, we return/refuse
  // without ever touching the credit ledger.
  if (runId) {
    const state = await beginRunDay(generationRunStore, {
      runId,
      dayId,
      tripId: id,
      now: new Date(),
    })
    if (state === "not-found") {
      throw createError({
        statusCode: 404,
        message:
          "This generation run has finished or was discarded. Discard it and start generating again.",
      })
    }
    if (state === "already-done") {
      // Not an error: the resumed loop asked for a day that is already done.
      // Reported as a no-op so the caller advances instead of retrying.
      return {
        success: true,
        skipped: true,
        proposal: null,
        messageId: null,
        message: "This day was already drafted by this run.",
      }
    }
    if (state === "in-flight") {
      throw createError({
        statusCode: 409,
        message: "This day is already being drafted. Give it a moment.",
      })
    }
  }

  // Set by every refund path below so the run's credit tally can be reversed
  // in step with the ledger — a refunded day must not stay on the run's bill.
  //
  // `usageMonth` is threaded in from the consume rather than recomputed: a
  // refund must reverse the month the spend was actually attributed to, not
  // whatever month it happens to be when the failure lands (a request that
  // starts at 23:59 on the 31st must not credit the next month's bucket).
  let creditRefunded = false
  // Tracks how much of `creditsCharged` has actually left the ledger so far —
  // see `chargedSoFar`. Starts at `false`: only `tryConsumeAiCredit`'s flat 1
  // credit has been taken until the extra-credit charge below succeeds. This
  // is what makes refundOnce correct on BOTH sides of that charge: refunding
  // the full `creditsCharged` before it has run would mint the difference as
  // free credits (only 1 was ever taken); refunding just 1 after it has run
  // would pocket the other 2 on every later failure.
  let extraChargeApplied = false
  const refundOnce = async (usageMonth: string): Promise<void> => {
    if (creditRefunded) return
    creditRefunded = true
    await refundAiCredit(
      session.user.id,
      usageMonth,
      chargedSoFar(creditsCharged, extraChargeApplied),
    )
  }

  const generate = async () => {
    // Atomically consume one AI credit (throws 429 if limit reached). Kept last
    // among the rejections that can be known without calling the model, so a
    // 403/404 never burns a credit. Note this still runs *after* the run claim
    // above, so a racer that loses the claim never reaches the ledger at all.
    const usageMonth = await tryConsumeAiCredit(session.user.id)

    // Fetch saved ideas for AI context
    const savedIdeasRows = await db.query.tripIdeas.findMany({
      where: eq(tripIdeas.tripId, id),
      columns: { name: true, type: true, description: true },
    })

    // Collect activities from OTHER days to avoid cross-day duplicates (especially restaurants)
    const allTripDays = await db.query.itineraryDays.findMany({
      where: eq(itineraryDays.tripId, id),
      orderBy: asc(itineraryDays.dayNumber),
      with: {
        activities: {
          columns: {
            id: true,
            name: true,
            type: true,
            placeId: true,
            lat: true,
            lng: true,
            address: true,
          },
        },
      },
    })
    const transportMode = normalizeTransportMode(trip.preferences?.transportMode)
    const otherDayActivities = [
      ...allTripDays.filter((d) => d.id !== dayId).flatMap((d) => d.activities),
      ...draftedStops(await loadChatHistory(id, session.user.id).catch(() => []), dayId),
    ]

    const previousStayDay = allTripDays
      .filter((d) => d.dayNumber < day.dayNumber && d.accommodationName)
      .toSorted((a, b) => b.dayNumber - a.dayNumber)[0]
    const startLocation = previousStayDay?.accommodationName
      ? {
          name: previousStayDay.accommodationName,
          address: previousStayDay.accommodationAddress,
          lat: previousStayDay.accommodationLat,
          lng: previousStayDay.accommodationLng,
        }
      : null

    // The forward counterpart of previousStayDay. Only used in thinking mode:
    // it is what lets generation see that the traveler relocates tomorrow and
    // finish today on the right side of the region.
    //
    // resolveStayContext carries "tonight" forward across a multi-night stay
    // (only the FIRST day of a stay sets accommodationName — see
    // buildTripShapeCtx) and only reports `next` when TOMORROW's carried stay
    // genuinely differs from tonight's. Reading day.accommodationName alone —
    // which is null on every night but the first — used to let a stay several
    // days out masquerade as relocating "after tonight" (finding 1, whole-
    // branch review): on an A/A/A/B trip, planning day 2 (still two nights
    // from the actual move) saw nextLocation = Hotel B.
    const { tonight: tonightStay, next: nextLocation } = resolveStayContext(
      allTripDays.map((d) => ({
        dayNumber: d.dayNumber,
        accommodationName: d.accommodationName,
        accommodationAddress: d.accommodationAddress,
        accommodationLat: d.accommodationLat,
        accommodationLng: d.accommodationLng,
      })),
      day.dayNumber,
    )

    // Flight context — landing/departure times shape what fits on this day.
    // Degrades to "no flights" on failure rather than blocking the request.
    let flights: FlightPromptInput[] = []
    try {
      const flightRows = await getTripFlightsForUser({ tripId: id, userId: session.user.id })
      flights = flightRows.map((f) => ({
        departureAirport: f.departureAirport,
        arrivalAirport: f.arrivalAirport,
        departureTimeUtc: f.departureTime?.toISOString() ?? null,
        arrivalTimeUtc: f.arrivalTime?.toISOString() ?? null,
        departureTimeLocal: f.departureTimeLocal,
        arrivalTimeLocal: f.arrivalTimeLocal,
      }))
    } catch (e: unknown) {
      console.error("[ai.post] Flight context unavailable, proceeding without:", e)
    }

    const dayNotes = await loadDayNotes({ countryCode: trip.countryCode, days: allTripDays })

    // The AI prompt and the web-research query want a CITY or area, never a
    // street address. This used to be `"<full street address> (near <dest>)"`,
    // which reached the model as `ALL places must be in 4-1 Nishishinjuku,
    // Shinjuku City, Tokyo 160-0023 (near Japan)` — a nonsensical constraint and
    // a poor search query, and it made the research cache key differ per day.
    //
    // Geographic precision comes from coordinates instead: dayCoords biases the
    // Places lookup during enrichment. Prefer the day's accommodation (where the
    // traveler actually is) over whichever activity happens to sort first.
    const dayLocation = trip.destination
    const geoActivity = day.activities.find((a) => a.lat != null && a.lng != null)
    const dayCoords =
      day.accommodationLat != null && day.accommodationLng != null
        ? { lat: day.accommodationLat, lng: day.accommodationLng }
        : geoActivity
          ? { lat: geoActivity.lat!, lng: geoActivity.lng! }
          : undefined

    // Process the user's request through the AI.
    //
    // Wrapped in a wall-clock budget: `processUserRequest` runs its model calls
    // through `withOneRetry`, so a thinking-mode generation can invoke the model
    // TWICE at ~8x normal latency. Without this the platform would kill the
    // function mid-call — skipping the catch below, so the credit consumed above
    // is never refunded and a run-bound request leaves its `runId` claimed until
    // the stale-claim window expires. The timeout cannot recall the in-flight
    // call, but it returns control here while the function is still alive, which
    // is what lets the refund run at all.
    const suggest = async () => {
      const result = await withTimeout(
        processUserRequest({
          prompt,
          intent,
          destination: dayLocation,
          tripDestination: trip.destination,
          // Research cache identity + search query. `destination` is free text (the
          // trip name, or a country name); the country code disambiguates two trips
          // to the same-named city, and the country name sharpens the web search.
          countryCode: trip.countryCode,
          countryName: trip.countryCode
            ? (countryByAlpha2.get(trip.countryCode)?.name ?? null)
            : null,
          tripId: id,
          dayId,
          transportMode,
          date: day.date,
          dayNumber: day.dayNumber,
          currencyCode: trip.currencyCode || "USD",
          existingActivities: day.activities.map((a) => ({
            id: a.id,
            name: a.name,
            type: a.type,
            suggestedTime: a.suggestedTime,
            estimatedDurationMinutes: a.estimatedDurationMinutes,
            address: a.address,
            lat: a.lat,
            lng: a.lng,
            openingHours: a.openingHours,
          })),
          accommodation: day.accommodationName
            ? {
                name: day.accommodationName,
                address: day.accommodationAddress,
                lat: day.accommodationLat,
                lng: day.accommodationLng,
              }
            : undefined,
          startLocation: startLocation
            ? {
                name: startLocation.name,
                address: startLocation.address,
                // Fetched at :168-175 and, until now, discarded right here. Without
                // them the model geolocated last night's hotel from its name alone.
                lat: startLocation.lat,
                lng: startLocation.lng,
              }
            : undefined,
          nextLocation: thinking && nextLocation ? nextLocation : undefined,
          tonightAccommodation: thinking && tonightStay ? { name: tonightStay.name } : undefined,
          tripShape: thinking
            ? allTripDays.map((d) => ({
                dayNumber: d.dayNumber,
                date: d.date,
                accommodationName: d.accommodationName,
              }))
            : undefined,
          preferences: trip.preferences ?? undefined,
          party: await loadPartySize(trip),
          otherDayActivities,
          tripNotes: trip.tripNotes,
          savedIdeas: savedIdeasRows,
          flights,
          dayNote: dayNotes.find((n) => n.dayId === dayId),
          thinking,
        }),
        GENERATION_MODEL_BUDGET_MS,
        "day generation",
      )
      return result.newActivities
    }

    const drafted = await draftStops(
      {
        day,
        location: dayLocation,
        coords: dayCoords,
        transportMode,
        startLocation,
        otherStops: otherDayActivities,
      },
      {
        suggest,
        enrich: enrichItinerary,
        fetchMatrix: getDistanceMatrix,
        store: (turn) => persistDraft({ tripId: id, userId: session.user.id, ...turn }),
        // Charged only once the model has answered, so a thinking request that
        // times out never pays three credits for nothing.
        charge: async () => {
          await chargeExtraAiCredits(session.user.id, creditsCharged - 1, usageMonth)
          extraChargeApplied = true
        },
        refund: () => refundOnce(usageMonth),
      },
    )

    await logTripAction({
      tripId: id,
      userId: session.user.id,
      action: "ai_prompt",
      description: `AI draft: ${drafted.message}`,
      metadata: { prompt, intent, suggested: drafted.proposal?.payload.activities.length ?? 0 },
    })

    return { success: true, skipped: false, ...drafted }
  }

  if (!runId) return generate()

  try {
    const result = await generate()
    await endRunDay(generationRunStore, { runId, dayId, ok: true, refunded: creditRefunded })
    return result
  } catch (e) {
    // Best-effort: if this write fails the day is left `in_progress` and the
    // stale-claim window makes it retryable anyway.
    await endRunDay(generationRunStore, {
      runId,
      dayId,
      ok: false,
      error: e instanceof Error ? e.message : String(e),
      refunded: creditRefunded,
    })
    throw e
  }
})

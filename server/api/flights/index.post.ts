import { and, eq } from "drizzle-orm"
import { formatCalendarDate } from "../../../app/utils/calendar-date"
import { db } from "../../db"
import { flights } from "../../db/schema"
import { createFlightSchema } from "../../utils/schemas"
import { lookupFlightLegs, FLIGHT_LOOKUP_SCHEMA_VERSION } from "../../lib/flight-api"
import { pickLeg, suggestLeg } from "../../lib/flight-legs"
import { loadStoredFlights } from "../../lib/stored-flights"

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const body = await readValidatedBody(event, createFlightSchema.parse)

  // If tripId provided, verify user has access to that trip
  if (body.tripId) {
    await requireTripAccess(body.tripId, session.user.id)
  }

  // One row per (user, flight number, date) — the unique index. Checked before
  // the paid AeroDataBox lookup; the insert below still guards the race.
  const duplicateMessage = `You've already added ${body.flightNumber} on ${formatCalendarDate(body.flightDate)}.`
  const existing = await db.query.flights.findFirst({
    where: and(
      eq(flights.userId, session.user.id),
      eq(flights.flightNumber, body.flightNumber),
      eq(flights.flightDate, body.flightDate),
    ),
    columns: { id: true },
  })
  if (existing) {
    throw createError({ statusCode: 409, message: duplicateMessage })
  }

  // One flight number can fly several legs. Take the one the user named, else
  // the one their other flights point to, else the first.
  const legs = await lookupFlightLegs(body.flightNumber, body.flightDate)
  const named = body.departureAirport ?? null
  if (named && legs.length > 0 && !legs.some((leg) => leg.departureAirport === named)) {
    throw createError({
      statusCode: 400,
      message: `${body.flightNumber} doesn't leave from ${named} on ${formatCalendarDate(body.flightDate)}.`,
    })
  }
  const departureAirport =
    named ??
    (legs.length > 1
      ? (suggestLeg(legs, await loadStoredFlights(session.user.id), body)?.departureAirport ?? null)
      : null)
  const flightData = pickLeg(legs, departureAirport)

  const [flight] = await db
    .insert(flights)
    .values({
      userId: session.user.id,
      flightNumber: body.flightNumber,
      flightDate: body.flightDate,
      tripId: body.tripId ?? null,
      airline: flightData?.airline ?? null,
      departureAirport: flightData?.departureAirport ?? named,
      arrivalAirport: flightData?.arrivalAirport ?? null,
      scheduledDepartureTime: flightData?.scheduledDepartureTime ?? null,
      actualDepartureTime: flightData?.actualDepartureTime ?? null,
      scheduledArrivalTime: flightData?.scheduledArrivalTime ?? null,
      actualArrivalTime: flightData?.actualArrivalTime ?? null,
      terminal: flightData?.terminal ?? null,
      gate: flightData?.gate ?? null,
      status: flightData?.status ?? "scheduled",
      rawApiResponse: flightData?.rawApiResponse ?? null,
      apiLastFetchedAt: flightData ? new Date() : null,
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    })
    .onConflictDoNothing({
      target: [flights.userId, flights.flightNumber, flights.flightDate],
    })
    .returning()

  // A concurrent add of the same flight won between the check and the insert.
  if (!flight) {
    throw createError({ statusCode: 409, message: duplicateMessage })
  }

  return flight
})

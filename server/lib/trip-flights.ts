import { and, eq, lt } from "drizzle-orm"
import { db as defaultDb } from "../db"
import { flights } from "../db/schema"
import {
  deriveFlightFields,
  lookupFlightLegs,
  withFlightTimeZones,
  FLIGHT_LOOKUP_SCHEMA_VERSION,
} from "./flight-api"
import { pickLeg, suggestLeg } from "./flight-legs"
import { compareFlightsByDeparture } from "../../shared/utils/flight-order"
import { refreshDueFlights, saveFlightLookup } from "./flight-refresh"

type FlightRow = typeof flights.$inferSelect
type DbHandle = typeof defaultDb

const REFETCH_COOLDOWN_MS = 24 * 60 * 60 * 1000

/**
 * Re-fetch a row stored under an older lookup version. Before version 2 every
 * row was given the flight number's first leg, so the leg is chosen afresh from
 * the user's other flights on the trip, keeping the stored one when they say nothing.
 */
async function maybeMigrateRow(
  db: DbHandle,
  row: FlightRow,
  siblings: FlightRow[],
): Promise<FlightRow> {
  if (row.lookupSchemaVersion >= FLIGHT_LOOKUP_SCHEMA_VERSION) return row

  if (row.apiLastFetchedAt) {
    const sinceLast = Date.now() - new Date(row.apiLastFetchedAt).getTime()
    if (sinceLast < REFETCH_COOLDOWN_MS) return row
  }

  const legs = await lookupFlightLegs(row.flightNumber, row.flightDate)
  const result = pickLeg(
    legs,
    suggestLeg(legs, siblings, row)?.departureAirport ?? row.departureAirport,
  )
  const now = new Date()

  if (result) {
    await db
      .update(flights)
      .set({
        airline: result.airline,
        departureAirport: result.departureAirport,
        arrivalAirport: result.arrivalAirport,
        scheduledDepartureTime: result.scheduledDepartureTime,
        actualDepartureTime: result.actualDepartureTime,
        scheduledArrivalTime: result.scheduledArrivalTime,
        actualArrivalTime: result.actualArrivalTime,
        terminal: result.terminal,
        gate: result.gate,
        status: result.status,
        rawApiResponse: result.rawApiResponse,
        apiLastFetchedAt: now,
        lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
      })
      .where(
        and(eq(flights.id, row.id), lt(flights.lookupSchemaVersion, FLIGHT_LOOKUP_SCHEMA_VERSION)),
      )
  } else {
    await db.update(flights).set({ apiLastFetchedAt: now }).where(eq(flights.id, row.id))
  }

  const fresh = await db.query.flights.findFirst({ where: eq(flights.id, row.id) })
  return fresh ?? row
}

/**
 * Return the flights linked to `tripId` that belong to `userId`. Flights are
 * user-scoped: a member of a shared trip only sees their own linked flights,
 * never another member's.
 *
 * `dbOverride` is for testing; production callers omit it and use the default
 * Drizzle handle.
 */
export async function getTripFlightsForUser(
  args: { tripId: string; userId: string },
  dbOverride?: DbHandle,
) {
  const db = dbOverride ?? defaultDb
  const rows = await db.query.flights.findMany({
    where: and(eq(flights.tripId, args.tripId), eq(flights.userId, args.userId)),
  })

  const upgraded: FlightRow[] = []
  for (const row of rows) {
    upgraded.push(await maybeMigrateRow(db, row, rows))
  }
  const migrated = await refreshDueFlights(upgraded, {
    save: (row, fresh, fetchedAt) => saveFlightLookup(row, fresh, fetchedAt, db),
  })

  // Order after the migration pass, not in SQL: a row that was just enriched
  // arrives with a departureTime the query could not have seen. Ordering here
  // also means the AI prompts that read these rows get the same sequence the
  // trip page shows, from the same comparator.
  migrated.sort(compareFlightsByDeparture)

  return migrated.map((row) =>
    Object.assign(withFlightTimeZones(row), deriveFlightFields(row.rawApiResponse)),
  )
}

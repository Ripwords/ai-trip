import { and, eq, gte, inArray, ne } from "drizzle-orm"
import { db } from "../db"
import { flights, reservations, stays, trips } from "../db/schema"
import { buildFeedEvents, type FeedEvent } from "./calendar-feed"
import { loadTripVisibility } from "./trip-visibility"

/** The earliest date the feed reaches back to: 12 months before `now`. */
export function feedCutoff(now: Date): string {
  const d = new Date(now)
  d.setUTCFullYear(d.getUTCFullYear() - 1)
  return d.toISOString().slice(0, 10)
}

/**
 * Everything the feed owner may see, and nothing more: stays and bookings from
 * trips they own or actively belong to, and only their *own* flights — a
 * co-member's flights are user-scoped and never reach this feed.
 *
 * Columns are listed explicitly so the encrypted confirmation number is never
 * read, let alone decrypted.
 */
export async function loadFeedEvents(userId: string, now: Date): Promise<FeedEvent[]> {
  const cutoff = feedCutoff(now)
  const { condition } = await loadTripVisibility(userId)

  const [visibleTrips, ownFlights] = await Promise.all([
    db
      .select({ id: trips.id, name: trips.name, destination: trips.destination })
      .from(trips)
      .where(and(condition, gte(trips.endDate, cutoff), ne(trips.status, "cancelled"))),
    db
      .select({
        id: flights.id,
        tripId: flights.tripId,
        flightNumber: flights.flightNumber,
        flightDate: flights.flightDate,
        airline: flights.airline,
        departureAirport: flights.departureAirport,
        arrivalAirport: flights.arrivalAirport,
        departureTime: flights.departureTime,
        arrivalTime: flights.arrivalTime,
      })
      .from(flights)
      .where(and(eq(flights.userId, userId), gte(flights.flightDate, cutoff))),
  ])

  const tripIds = visibleTrips.map((t) => t.id)
  const tripNames = new Map(visibleTrips.map((t) => [t.id, t.name ?? t.destination]))
  if (tripIds.length === 0) {
    return buildFeedEvents({ flights: ownFlights, stays: [], reservations: [], tripNames })
  }

  const [tripStays, tripReservations] = await Promise.all([
    db
      .select({
        id: stays.id,
        tripId: stays.tripId,
        name: stays.name,
        address: stays.address,
        checkIn: stays.checkIn,
        checkOut: stays.checkOut,
      })
      .from(stays)
      .where(inArray(stays.tripId, tripIds)),
    db
      .select({
        id: reservations.id,
        tripId: reservations.tripId,
        type: reservations.type,
        source: reservations.source,
        status: reservations.status,
        name: reservations.name,
        provider: reservations.provider,
        startDate: reservations.startDate,
        endDate: reservations.endDate,
      })
      .from(reservations)
      .where(inArray(reservations.tripId, tripIds)),
  ])

  return buildFeedEvents({
    flights: ownFlights,
    stays: tripStays,
    reservations: tripReservations,
    tripNames,
  })
}

import { and, eq, inArray } from "drizzle-orm"
import { db } from "../db"
import { flights, tripMembers, trips, userProfiles, visitedCountries } from "../db/schema"
import type { RecapInput, RecapTrip } from "#shared/utils/recap"
import { getCountryForAirport } from "../utils/iata-country-map"

function isRole(role: string): role is RecapTrip["role"] {
  return role === "owner" || role === "editor" || role === "viewer"
}

// An unknown role grants the least: it never counts as travelling.
const asRole = (role: string): RecapTrip["role"] => (isRole(role) ? role : "viewer")

/** Everything `buildYearRecap` needs for one user, read in four queries. */
export async function loadRecapInput(userId: string): Promise<RecapInput> {
  const tripColumns = {
    id: trips.id,
    startDate: trips.startDate,
    endDate: trips.endDate,
    countryCode: trips.countryCode,
    status: trips.status,
  }
  const [owned, memberships, flightRows, visited, profile] = await Promise.all([
    db.select(tripColumns).from(trips).where(eq(trips.userId, userId)),
    db
      .select({ tripId: tripMembers.tripId, role: tripMembers.role })
      .from(tripMembers)
      .where(and(eq(tripMembers.userId, userId), eq(tripMembers.status, "active"))),
    db
      .select({
        id: flights.id,
        flightNumber: flights.flightNumber,
        flightDate: flights.flightDate,
        airline: flights.airline,
        departureAirport: flights.departureAirport,
        arrivalAirport: flights.arrivalAirport,
        departureTime: flights.departureTime,
        arrivalTime: flights.arrivalTime,
        status: flights.status,
      })
      .from(flights)
      .where(eq(flights.userId, userId)),
    db
      .select({
        countryCode: visitedCountries.countryCode,
        countryName: visitedCountries.countryName,
        visitType: visitedCountries.visitType,
        visitedAt: visitedCountries.visitedAt,
      })
      .from(visitedCountries)
      .where(eq(visitedCountries.userId, userId)),
    db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, userId),
      columns: { nationality: true },
    }),
  ])

  const roleByTrip = new Map(memberships.map((m) => [m.tripId, asRole(m.role)]))
  const memberTrips =
    roleByTrip.size === 0
      ? []
      : await db
          .select(tripColumns)
          .from(trips)
          .where(inArray(trips.id, [...roleByTrip.keys()]))

  return {
    trips: [
      ...owned.map((t) => ({ ...t, role: "owner" as const })),
      ...memberTrips.map((t) => ({ ...t, role: roleByTrip.get(t.id) ?? ("viewer" as const) })),
    ],
    flights: flightRows.map((f) => ({
      ...f,
      departureTime: f.departureTime?.toISOString() ?? null,
      arrivalTime: f.arrivalTime?.toISOString() ?? null,
      departureCountry: f.departureAirport
        ? (getCountryForAirport(f.departureAirport) ?? null)
        : null,
      arrivalCountry: f.arrivalAirport ? (getCountryForAirport(f.arrivalAirport) ?? null) : null,
    })),
    visitedCountries: visited,
    nationality: profile?.nationality ?? null,
  }
}

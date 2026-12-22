import { and, count, eq, inArray, ne, or, sql } from "drizzle-orm"
import { db } from "../db"
import {
  checklistItems,
  checklists,
  flights,
  notificationPreferences,
  pushSubscriptions,
  tripMembers,
  trips,
} from "../db/schema"
import { airportClock } from "./airport-timezones"
import { addDays, type ReminderFlight, type ReminderTrip } from "./reminders"

/** Everyone with at least one device to send to. */
export async function peopleWithDevices(): Promise<string[]> {
  const rows = await db.selectDistinct({ userId: pushSubscriptions.userId }).from(pushSubscriptions)
  return rows.map((r) => r.userId)
}

export async function ownsDevice(userId: string, endpoint: string): Promise<boolean> {
  const row = await db.query.pushSubscriptions.findFirst({
    columns: { id: true },
    where: and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)),
  })
  return row !== undefined
}

export async function mutedKinds(userId: string) {
  const row = await db.query.notificationPreferences.findFirst({
    where: eq(notificationPreferences.userId, userId),
  })
  return row?.muted ?? []
}

export async function upcomingTrips(userId: string, today: string): Promise<ReminderTrip[]> {
  const joined = db
    .select({ id: tripMembers.tripId })
    .from(tripMembers)
    .where(and(eq(tripMembers.userId, userId), eq(tripMembers.status, "active")))
  return db
    .select({
      id: trips.id,
      title: sql<string>`coalesce(nullif(${trips.name}, ''), ${trips.destination})`,
      startDate: trips.startDate,
      openItems: count(checklistItems.id),
    })
    .from(trips)
    .leftJoin(checklists, eq(checklists.tripId, trips.id))
    .leftJoin(
      checklistItems,
      and(eq(checklistItems.checklistId, checklists.id), eq(checklistItems.checked, false)),
    )
    .where(
      and(
        or(eq(trips.userId, userId), inArray(trips.id, joined)),
        ne(trips.status, "cancelled"),
        inArray(trips.startDate, [addDays(today, 1), addDays(today, 7)]),
      ),
    )
    .groupBy(trips.id)
    .orderBy(trips.startDate, trips.id)
}

/** Flights around tomorrow. The airport's own clock decides which day each one leaves. */
export async function nearbyFlights(userId: string, today: string): Promise<ReminderFlight[]> {
  const rows = await db.query.flights.findMany({
    where: and(
      eq(flights.userId, userId),
      ne(flights.status, "cancelled"),
      inArray(flights.flightDate, [today, addDays(today, 1), addDays(today, 2)]),
    ),
  })
  return rows.map((f) => {
    const clock =
      f.departureTime && f.departureAirport
        ? airportClock(f.departureTime, f.departureAirport)
        : null
    return {
      number: f.flightNumber,
      from: f.departureAirport,
      to: f.arrivalAirport,
      date: clock?.date ?? f.flightDate,
      time: clock?.time ?? null,
      terminal: f.terminal,
      tripId: f.tripId,
    }
  })
}

import { eq } from "drizzle-orm"
import { db } from "../db"
import { flights } from "../db/schema"
import type { StoredFlight } from "./flight-legs"

/** Every flight the user has stored, as the leg inference reads them. */
export function loadStoredFlights(userId: string): Promise<StoredFlight[]> {
  return db.query.flights.findMany({
    where: eq(flights.userId, userId),
    columns: {
      flightNumber: true,
      flightDate: true,
      departureAirport: true,
      arrivalAirport: true,
      scheduledDepartureTime: true,
      scheduledArrivalTime: true,
    },
  })
}

import { formatCalendarDate } from "./calendar-date"
import {
  arrivalDelayMinutes,
  departureDelayMinutes,
  type LegTimes,
} from "#shared/utils/flight-times"

/** `45m`, `6h`, `8h 13m`. Negative spans are formatted as their magnitude. */
export function formatDuration(minutes: number): string {
  const total = Math.abs(minutes)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

function delayClause(flightNumber: string, verb: string, minutes: number | null): string | null {
  if (minutes === null || minutes === 0) return null
  return `${flightNumber} ${verb} ${formatDuration(minutes)} ${minutes > 0 ? "late" : "early"}`
}

/**
 * The factual line under a flown layover's headline, e.g.
 * "Booked 6h · EK76 left 2h 13m late". Null when there is nothing factual to add.
 */
export function layoverFactLine(input: {
  scheduledMinutes: number | null
  inboundFlightNumber: string
  inboundArrivalDelayMinutes: number | null
  outboundFlightNumber: string
  outboundDepartureDelayMinutes: number | null
}): string | null {
  const clauses = [
    input.scheduledMinutes === null ? null : `Booked ${formatDuration(input.scheduledMinutes)}`,
    delayClause(input.inboundFlightNumber, "landed", input.inboundArrivalDelayMinutes),
    delayClause(input.outboundFlightNumber, "left", input.outboundDepartureDelayMinutes),
  ].filter((clause): clause is string => clause !== null)

  return clauses.length === 0 ? null : clauses.join(" · ")
}

export interface DelayNote {
  /** e.g. "Left 2h 13m late" or "Landed 20m early". */
  label: string
  /** The scheduled instant it slipped from; the card renders it with NuxtTime. */
  scheduledTime: string
  /** The zone of the airport it happened at, so the time reads as the local clock. */
  timeZone: string | null
  tone: "late" | "early"
}

function delayNote(
  verb: string,
  scheduled: string | Date | null,
  minutes: number | null,
  timeZone: string | null | undefined,
): DelayNote | null {
  if (minutes === null || minutes === 0 || !scheduled) return null
  return {
    label: `${verb} ${formatDuration(minutes)} ${minutes > 0 ? "late" : "early"}`,
    scheduledTime: new Date(scheduled).toISOString(),
    timeZone: timeZone ?? null,
    tone: minutes > 0 ? "late" : "early",
  }
}

/** Departure then arrival, each present only when that delay is non-null and non-zero. */
export function delayNotes(
  flight: LegTimes & { departureTimeZone?: string | null; arrivalTimeZone?: string | null },
): DelayNote[] {
  return [
    delayNote(
      "Left",
      flight.scheduledDepartureTime,
      departureDelayMinutes(flight),
      flight.departureTimeZone,
    ),
    delayNote(
      "Landed",
      flight.scheduledArrivalTime,
      arrivalDelayMinutes(flight),
      flight.arrivalTimeZone,
    ),
  ].filter((note): note is DelayNote => note !== null)
}

/** "KIX → TPE", or only the airport that is known. Null when neither is. */
export function flightRoute(flight: {
  departureAirport: string | null
  arrivalAirport: string | null
}): string | null {
  const { departureAirport: from, arrivalAirport: to } = flight
  if (from && to) return `${from} → ${to}`
  if (from) return `from ${from}`
  if (to) return `to ${to}`
  return null
}

/** "2027-01-04 13:25+09:00" → "13:25", the airport's own clock. */
function localClock(timeLocal: string | null): string | null {
  return timeLocal?.slice(11, 16) || null
}

export function legTimes(
  departureTimeLocal: string | null,
  arrivalTimeLocal: string | null,
): string | null {
  const leaves = localClock(departureTimeLocal)
  const lands = localClock(arrivalTimeLocal)
  if (leaves && lands) return `${leaves}–${lands}`
  if (leaves) return `leaves ${leaves}`
  if (lands) return `lands ${lands}`
  return null
}

export function deleteFlightPrompt(flight: {
  flightNumber: string
  flightDate: string
  trip?: { destination: string } | null
}): { title: string; message: string } {
  return {
    title: `Delete ${flight.flightNumber} on ${formatCalendarDate(flight.flightDate)}?`,
    message: flight.trip
      ? `It will be removed from your flights and from your ${flight.trip.destination} trip.`
      : "It will be removed from your flights.",
  }
}

function shiftDays(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00Z`)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

/**
 * The trips worth offering for a flight, soonest first, with the trip it falls
 * in at the top. People often fly out the evening before or land the day after.
 */
export function tripsForFlight<T extends { startDate: string; endDate: string }>(
  trips: T[],
  flightDate: string,
  today: string,
): T[] {
  const since = flightDate < today ? shiftDays(flightDate, -1) : today
  const covers = (trip: T) =>
    trip.startDate <= shiftDays(flightDate, 1) && trip.endDate >= shiftDays(flightDate, -1)
  return trips
    .filter((trip) => trip.endDate >= since)
    .toSorted(
      (a, b) => Number(covers(b)) - Number(covers(a)) || a.startDate.localeCompare(b.startDate),
    )
}

export function importSummary(counts: {
  fresh: number
  known: number
  unreadable: number
}): string {
  const { fresh, known, unreadable } = counts
  const sentences = [
    fresh > 0 ? `${fresh} new ${fresh === 1 ? "flight" : "flights"}.` : null,
    known > 0 ? `${known} ${known === 1 ? "is" : "are"} already in your flights.` : null,
    unreadable > 0
      ? `${unreadable} ${unreadable === 1 ? "row" : "rows"} can't be read and will be skipped.`
      : null,
  ].filter((sentence) => sentence !== null)
  return sentences.join(" ") || "No flights in this file."
}

import type { NotificationKind, PushPayload } from "../../shared/utils/notifications"

export interface ReminderTrip {
  id: string
  title: string
  startDate: string
  /** Unticked checklist items. */
  openItems: number
}

export interface ReminderFlight {
  number: string
  from: string | null
  to: string | null
  /** Date and clock at the departure airport. */
  date: string
  time: string | null
  terminal: string | null
  tripId: string | null
}

export interface Reminder {
  key: string
  kind: NotificationKind
  payload: PushPayload
}

export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}

const checklistLine = (open: number) =>
  `${open} ${open === 1 ? "thing" : "things"} left on your checklist.`

const at = (time: string | null) => (time ? ` at ${time}` : "")
const route = (f: ReminderFlight) => (f.from && f.to ? `${f.from} to ${f.to}` : null)

function flightReminder(flights: ReminderFlight[], date: string): Reminder {
  const [first, ...rest] = flights as [ReminderFlight, ...ReminderFlight[]]
  const lines = [
    route(first),
    first.terminal && `Terminal ${first.terminal}`,
    ...rest.map((f) => `Then ${[f.number, route(f)].filter(Boolean).join(", ")}${at(f.time)}`),
  ].filter(Boolean)
  return {
    key: `flights:${date}`,
    kind: "flights",
    payload: {
      title: `${first.number} tomorrow${at(first.time)}`,
      body: lines.length > 0 ? `${lines.join(". ")}.` : "Open your flight details.",
      url: first.tripId ? `/trips/${first.tripId}` : "/flights",
      tag: `flights:${date}`,
    },
  }
}

/** One person's reminders for today. */
export function remindersFor(input: {
  today: string
  trips: ReminderTrip[]
  flights: ReminderFlight[]
  muted: readonly NotificationKind[]
}): Reminder[] {
  const tomorrow = addDays(input.today, 1)
  const nextWeek = addDays(input.today, 7)
  const flights = input.muted.includes("flights")
    ? []
    : input.flights
        .filter((f) => f.date === tomorrow)
        .toSorted((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"))
  const trips = input.muted.includes("trips") ? [] : input.trips

  const reminders: Reminder[] = []
  let flightTold = false
  for (const trip of trips) {
    const leaving = trip.startDate === tomorrow
    if (!leaving && trip.startDate !== nextWeek) continue

    const lines: string[] = []
    const flight = flights[0]
    if (leaving && flight && !flightTold) {
      const from = flight.from ? ` ${flight.from}` : ""
      lines.push(`${flight.number} leaves${from}${at(flight.time) || " tomorrow"}.`)
      flightTold = true
    }
    if (trip.openItems > 0) lines.push(checklistLine(trip.openItems))
    if (lines.length === 0)
      lines.push(
        leaving ? "Open your plan to see day one." : "Check your plan and bookings before you go.",
      )

    reminders.push({
      key: `trip:${trip.id}:${leaving ? "day" : "week"}:${trip.startDate}`,
      kind: "trips",
      payload: {
        title: `${trip.title} ${leaving ? "tomorrow" : "in a week"}`,
        body: lines.join(" "),
        url: `/trips/${trip.id}`,
        tag: `trip:${trip.id}`,
      },
    })
  }
  if (flights.length > 0 && !flightTold) reminders.push(flightReminder(flights, tomorrow))
  return reminders
}

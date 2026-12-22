interface EditableStop {
  name: string
  description: string | null
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
  costEstimate: string | null
  notes: string | null
  locked: boolean
}

export interface StopForm {
  name: string
  dayId: string
  /** "HH:MM", or empty. */
  time: string
  /** A number input gives back "" when it is emptied. */
  duration: number | ""
  description: string
  cost: string
  notes: string
  pinned: boolean
}

export type StopFormCheck =
  | { ok: true; changes: Partial<EditableStop>; toDayId: string | null }
  | { ok: false; field: "name" | "duration" | "cost"; message: string }

export function stopForm(stop: EditableStop, dayId: string): StopForm {
  const time = stop.suggestedTime?.match(/^(\d{1,2}):(\d{2})/)
  return {
    name: stop.name,
    dayId,
    time: time ? `${time[1]!.padStart(2, "0")}:${time[2]}` : "",
    duration: stop.estimatedDurationMinutes ?? "",
    description: stop.description ?? "",
    cost: stop.costEstimate ?? "",
    notes: stop.notes ?? "",
    pinned: stop.locked,
  }
}

/** Only what the traveler changed, so a save never writes back a value they did not touch. */
export function checkStopForm(before: StopForm, after: StopForm): StopFormCheck {
  const name = after.name.trim()
  if (!name) return { ok: false, field: "name", message: "Give this stop a name." }
  if (after.duration !== "" && !(Number.isInteger(after.duration) && after.duration > 0)) {
    return { ok: false, field: "duration", message: "Use whole minutes, like 90." }
  }
  const cost = after.cost.replaceAll(",", "").trim()
  if (after.cost !== before.cost && cost && !/^\d+(\.\d+)?$/.test(cost)) {
    return { ok: false, field: "cost", message: "Use a number, like 25." }
  }

  const changes: Partial<EditableStop> = {}
  if (after.name !== before.name) changes.name = name
  if (after.time !== before.time) changes.suggestedTime = after.time || null
  if (after.duration !== before.duration) changes.estimatedDurationMinutes = after.duration || null
  if (after.description !== before.description) {
    changes.description = after.description.trim() || null
  }
  if (after.cost !== before.cost) changes.costEstimate = cost || null
  if (after.notes !== before.notes) changes.notes = after.notes.trim() || null
  if (after.pinned !== before.pinned) changes.locked = after.pinned
  return { ok: true, changes, toDayId: after.dayId === before.dayId ? null : after.dayId }
}

import { hasNeed, mergeMustRespect } from "#shared/utils/must-respect"
import { proposalRowKeys } from "#shared/utils/proposal-rows"
import { formatTime12h } from "../composables/useTimeFormat"
import type { Proposal } from "../types/proposal"
import { formatDuration } from "./flight-facts"

interface CardStop {
  id: string
  name: string
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
}

/** The parts of a loaded day a proposal card is checked against. */
export interface CardDay {
  accommodationName: string | null
  activities: CardStop[]
}

export interface ProposalCardRow {
  id?: string
  name: string
  detail: string
  /** The stop left the day after this was suggested, so applying skips it. */
  gone?: boolean
}

export interface ProposalCard {
  headline: string
  rows: ProposalCardRow[]
  note?: string
  /** What the change leaves alone on its day. */
  keeps?: string
  applyLabel: string
  applicable: boolean
}

/** The parts of the trip outside the card's own day. */
export interface CardTrip {
  dayLabels?: Record<string, string>
  mustRespect?: string | null
}

const NO_TIME = "No time set"

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`
}

function timeText(time: string | null | undefined): string {
  return formatTime12h(time) || NO_TIME
}

function kindText(type: string | undefined): string {
  return type ? type.charAt(0).toUpperCase() + type.slice(1) : ""
}

function goneRow(proposal: Proposal, id: string): ProposalCardRow {
  return {
    id,
    name: proposal.activityNames?.[id] ?? "A stop",
    detail: "No longer on this day",
    gone: true,
  }
}

/** One stop reads best by name; several read best as a count. */
function stopsText(names: (string | undefined)[]): string {
  const [only] = names
  return names.length === 1 && only ? only : plural(names.length, "stop")
}

function keepsLine(count: number): { keeps?: string } {
  return count > 0 ? { keeps: `Keeps ${plural(count, "other stop")}` } : {}
}

function orderCard(
  proposal: Proposal,
  orderedIds: string[],
  times: Map<string, string>,
  stops: CardStop[],
  dayLabel: string,
): ProposalCard {
  const byId = new Map(stops.map((s) => [s.id, s]))
  const listed = [...new Set(orderedIds)]
  const live = listed.flatMap((id) => byId.get(id) ?? [])
  // Mirrors the server's resolveDayOrder: listed stops lead, the rest follow.
  const order = [...live, ...stops.filter((s) => !listed.includes(s.id))]
  const retimed = times.size > 0
  return {
    headline: retimed ? `Reorder ${dayLabel} and update times` : `Reorder ${dayLabel}`,
    rows: [
      ...order.map((s) => {
        const next = times.get(s.id)
        const from = timeText(s.suggestedTime)
        return {
          id: s.id,
          name: s.name,
          detail: next && next !== s.suggestedTime ? `${from} → ${timeText(next)}` : from,
        }
      }),
      ...listed.filter((id) => !byId.has(id)).map((id) => goneRow(proposal, id)),
    ],
    ...(retimed ? {} : { note: "Times stay the same" }),
    applyLabel: `Reorder ${dayLabel}`,
    applicable: live.length > 0,
  }
}

/**
 * What a proposal will really do, read from its payload and the day as it is
 * now. The model's own summary is never used here: it is free text, and it has
 * named a different stop from the one the payload removes.
 */
export function describeProposal(
  proposal: Proposal,
  day: CardDay | undefined,
  dayLabel: string,
  trip: CardTrip = {},
): ProposalCard {
  const stops = day?.activities ?? []
  const byId = new Map(stops.map((s) => [s.id, s]))

  switch (proposal.kind) {
    case "add-activities": {
      const added = proposal.payload.activities
      if (proposal.draft) {
        return {
          headline: `Suggested for ${dayLabel}`,
          rows: added.map((a) => ({
            name: a.name,
            detail: [timeText(a.suggestedTime), kindText(a.type)].filter(Boolean).join(" · "),
          })),
          ...(stops.length === 0
            ? {}
            : {
                keeps:
                  stops.length === 1
                    ? "Your 1 stop stays as it is."
                    : `Your ${stops.length} stops stay as they are.`,
              }),
          applyLabel: `Add ${plural(added.length, "stop")}`,
          applicable: day !== undefined,
        }
      }
      return {
        headline: `Add ${stopsText(added.map((a) => a.name))} to ${dayLabel}`,
        rows: added.map((a) => ({ name: a.name, detail: timeText(a.suggestedTime) })),
        ...keepsLine(stops.length),
        applyLabel: `Add ${plural(added.length, "stop")}`,
        applicable: day !== undefined,
      }
    }
    case "remove-activities": {
      const ids = proposal.payload.activityIds
      const live = ids.flatMap((id) => byId.get(id) ?? [])
      const names = live.length
        ? live.map((s) => s.name)
        : ids.map((id) => proposal.activityNames?.[id])
      return {
        headline: `Remove ${stopsText(names)} from ${dayLabel}`,
        rows: ids.map((id) => {
          const stop = byId.get(id)
          return stop
            ? { id, name: stop.name, detail: timeText(stop.suggestedTime) }
            : goneRow(proposal, id)
        }),
        ...keepsLine(live.length ? stops.length - live.length : 0),
        applyLabel: `Remove ${plural(names.length, "stop")}`,
        applicable: live.length > 0,
      }
    }
    case "reschedule": {
      const updates = proposal.payload.updates
      const live = updates.filter((u) => byId.has(u.activityId)).length
      const change = `Change ${plural(live || updates.length, "time")}`
      return {
        headline: `${change} on ${dayLabel}`,
        rows: updates.map((u) => {
          const stop = byId.get(u.activityId)
          if (!stop) return goneRow(proposal, u.activityId)
          const from = timeText(stop.suggestedTime)
          const to = timeText(u.suggestedTime)
          const parts = [from === to ? to : `${from} → ${to}`]
          const before = stop.estimatedDurationMinutes
          if (before !== u.estimatedDurationMinutes) {
            const after = formatDuration(u.estimatedDurationMinutes)
            parts.push(before ? `${formatDuration(before)} → ${after}` : after)
          }
          return { id: stop.id, name: stop.name, detail: parts.join(", ") }
        }),
        ...keepsLine(live ? stops.length - live : 0),
        applyLabel: change,
        applicable: live > 0,
      }
    }
    case "reorder-activities":
      return orderCard(proposal, proposal.payload.orderedActivityIds, new Map(), stops, dayLabel)
    case "optimize-route": {
      const { orderedActivities, orderedActivityIds } = proposal.payload
      if (orderedActivities?.length) {
        const times = new Map(orderedActivities.map((a) => [a.id, a.suggestedTime]))
        return orderCard(proposal, [...times.keys()], times, stops, dayLabel)
      }
      if (orderedActivityIds?.length) {
        return orderCard(proposal, orderedActivityIds, new Map(), stops, dayLabel)
      }
      return {
        headline: `Reorder ${dayLabel} and update times`,
        rows: [],
        note: "Times will be recalculated",
        applyLabel: `Reorder ${dayLabel}`,
        applicable: stops.length > 0,
      }
    }
    case "set-accommodation": {
      const { name } = proposal.payload
      const current = day?.accommodationName
      return {
        headline: `Set stay for ${dayLabel}`,
        rows: [{ name, detail: current && current !== name ? `Replaces ${current}` : "" }],
        applyLabel: "Set stay",
        applicable: day !== undefined,
      }
    }
    case "swap-activity": {
      const { activityId, activity } = proposal.payload
      const old = byId.get(activityId)
      const oldName = old?.name ?? proposal.activityNames?.[activityId] ?? "a stop"
      return {
        headline: `Swap ${oldName} for ${activity.name}`,
        rows: [
          old
            ? { id: old.id, name: old.name, detail: `Comes off ${dayLabel}` }
            : goneRow(proposal, activityId),
          { name: activity.name, detail: timeText(activity.suggestedTime) },
        ],
        ...keepsLine(old ? stops.length - 1 : 0),
        applyLabel: "Swap",
        applicable: old !== undefined,
      }
    }
    case "move-activity": {
      const { activityId, toDayId, suggestedTime } = proposal.payload
      const stop = byId.get(activityId)
      const name = stop?.name ?? proposal.activityNames?.[activityId] ?? "a stop"
      const toDay = trip.dayLabels?.[toDayId]
      const from = timeText(stop?.suggestedTime)
      const to = timeText(suggestedTime)
      return {
        headline: `Move ${name} to ${toDay ?? "another day"}`,
        rows: [
          stop
            ? { id: stop.id, name, detail: from === to ? to : `${from} → ${to}` }
            : goneRow(proposal, activityId),
        ],
        ...(toDay ? {} : { note: "That day is no longer on the trip." }),
        ...keepsLine(stop ? stops.length - 1 : 0),
        applyLabel: `Move to ${toDay ?? "another day"}`,
        applicable: stop !== undefined && toDay !== undefined,
      }
    }
    case "remember": {
      const { text } = proposal.payload
      const merged = mergeMustRespect(trip.mustRespect, text)
      const note =
        merged === null
          ? hasNeed(trip.mustRespect, text)
            ? "Already in Must respect."
            : "Must respect is full. Shorten it in trip settings first."
          : merged === text
            ? undefined
            : `Must respect will read: ${merged}`
      return {
        headline: "Remember for this trip?",
        rows: [{ name: text, detail: "" }],
        ...(note ? { note } : {}),
        applyLabel: "Remember",
        applicable: merged !== null,
      }
    }
  }
}

/** The rows that would be applied: what the traveler left ticked, minus stops already gone. */
export function tickedKeys(
  proposal: Proposal,
  day: CardDay | undefined,
  ticked?: readonly string[],
): string[] {
  const here = new Set(day?.activities.map((a) => a.id))
  return proposalRowKeys(proposal).filter(
    (key) =>
      (proposal.kind === "add-activities" || here.has(key)) && (!ticked || ticked.includes(key)),
  )
}

/** Whether the card's main button does anything, given the rows left ticked. */
export function canApply(
  proposal: Proposal,
  day: CardDay | undefined,
  trip: CardTrip,
  ticked?: readonly string[],
): boolean {
  const pickable = proposalRowKeys(proposal).length > 0
  return (
    describeProposal(proposal, day, "", trip).applicable &&
    (!pickable || tickedKeys(proposal, day, ticked).length > 0)
  )
}

/** The one line an applied card shrinks to. Reads the payload only: the day has moved on. */
export function appliedProposalText(
  proposal: Proposal,
  dayLabel: string,
  dayLabels: Record<string, string> = {},
): string {
  switch (proposal.kind) {
    case "add-activities":
      return `Added ${stopsText(proposal.payload.activities.map((a) => a.name))} to ${dayLabel}`
    case "remove-activities":
      return `Removed ${stopsText(proposal.payload.activityIds.map((id) => proposal.activityNames?.[id]))} from ${dayLabel}`
    case "reschedule":
      return `Changed ${plural(proposal.payload.updates.length, "time")} on ${dayLabel}`
    case "reorder-activities":
    case "optimize-route":
      return `Reordered ${dayLabel}`
    case "set-accommodation":
      return `Set ${proposal.payload.name} as the stay for ${dayLabel}`
    case "swap-activity": {
      const { activityId, activity } = proposal.payload
      return `Swapped ${proposal.activityNames?.[activityId] ?? "a stop"} for ${activity.name} on ${dayLabel}`
    }
    case "move-activity": {
      const { activityId, toDayId } = proposal.payload
      return `Moved ${proposal.activityNames?.[activityId] ?? "a stop"} to ${dayLabels[toDayId] ?? "another day"}`
    }
    case "remember":
      return `Added to Must respect: ${proposal.payload.text}`
  }
}

export interface RemovalImpact {
  comments: number
  votes: number
  expenses: number
}

function joinNames(names: string[]): string {
  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

/** `impact` is null when it could not be checked, which must not read as "nothing to lose". */
export function removalConfirmText(names: string[], impact: RemovalImpact | null): string {
  const removes = `Removes ${joinNames(names)}.`
  const single = names.length === 1
  const back = `Undo brings the ${single ? "stop" : "stops"} back, but`
  if (!impact) {
    return `${removes} ${back} not any comments, votes or expense links on ${single ? "it" : "them"}.`
  }
  const lost = [
    ...(impact.comments ? [plural(impact.comments, "comment")] : []),
    ...(impact.votes ? [plural(impact.votes, "vote")] : []),
  ]
  const losses = [
    ...(lost.length ? [`not ${single ? "its" : "their"} ${joinNames(lost)}`] : []),
    ...(impact.expenses
      ? [
          `${plural(impact.expenses, "expense")} ${impact.expenses === 1 ? "stays" : "stay"} unlinked`,
        ]
      : []),
  ]
  return losses.length
    ? `${removes} ${back} ${losses.join(", and ")}.`
    : `${removes} You can undo this.`
}

/** The days a card changes when it is applied. */
export function touchedDays(p: Proposal): string[] {
  if (p.kind === "remember") return []
  return p.kind === "move-activity" ? [p.dayId, p.payload.toDayId] : [p.dayId]
}

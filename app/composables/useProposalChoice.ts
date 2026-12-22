import { computed } from "vue"
import { proposalRowKeys, trimProposal } from "#shared/utils/proposal-rows"
import type { Proposal } from "../types/proposal"
import {
  canApply,
  describeProposal,
  tickedKeys,
  type CardDay,
  type CardTrip,
} from "../utils/proposal-card"

/** What a card shows and would apply, given the rows the traveler left ticked. */
export function useProposalChoice(
  source: () => {
    proposal: Proposal
    day: CardDay | undefined
    dayLabel: string
    trip: CardTrip
    ticked: string[] | undefined
    applying: boolean
  },
  onTick: (keys: string[]) => void,
) {
  const keys = computed(() => proposalRowKeys(source().proposal))
  const pickable = computed(() => keys.value.length > 1)
  const chosenKeys = computed(() => {
    const { proposal, day, ticked } = source()
    return tickedKeys(proposal, day, ticked)
  })
  const describe = (proposal: Proposal) => {
    const { day, dayLabel, trip } = source()
    return describeProposal(proposal, day, dayLabel, trip)
  }
  const full = computed(() => describe(source().proposal))
  const chosen = computed(() => {
    const trimmed = trimProposal(source().proposal, chosenKeys.value)
    return trimmed ? describe(trimmed) : full.value
  })
  const noneTicked = computed(
    () => pickable.value && full.value.applicable && chosenKeys.value.length === 0,
  )
  const applicable = computed(() => {
    const { proposal, day, trip, ticked } = source()
    return canApply(proposal, day, trip, ticked)
  })
  const applyLabel = computed(() => {
    const { applying, proposal } = source()
    if (applying) return proposal.draft ? "Adding…" : "Applying…"
    return noneTicked.value ? "Choose at least one" : chosen.value.applyLabel
  })

  function toggle(key: string) {
    const now = new Set(chosenKeys.value)
    if (!now.delete(key)) now.add(key)
    onTick(keys.value.filter((k) => now.has(k)))
  }

  return { keys, pickable, chosenKeys, full, chosen, noneTicked, applicable, applyLabel, toggle }
}

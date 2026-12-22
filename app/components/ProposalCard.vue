<script setup lang="ts">
import { DISMISS_REASONS, type DismissReason } from "#shared/utils/dismiss-reasons"
import { proposalRowKeys, trimProposal } from "#shared/utils/proposal-rows"
import type { Proposal } from "~/types/proposal"
import {
  appliedProposalText,
  canApply,
  describeProposal,
  tickedKeys,
  type CardDay,
} from "~/utils/proposal-card"

const props = defineProps<{
  proposal: Proposal
  state: "pending" | "applying" | "applied" | "dismissed"
  superseded: boolean
  /** A later reply offered an alternative to this card. */
  replaced?: boolean
  undoable: boolean
  undone: boolean
  /** The rows that were applied, when it was not all of them. */
  kept?: string[]
  /** The rows left ticked. Undefined until the traveler changes one. */
  ticked?: string[]
  day: CardDay | undefined
  dayLabels: Record<string, string>
  mustRespect?: string | null
}>()

const emit = defineEmits<{
  apply: []
  dismiss: [reason?: DismissReason]
  /** The traveler wants to say it in their own words. */
  explain: []
  undo: []
  tick: [keys: string[]]
}>()

const KINDS: Record<
  Proposal["kind"],
  { label: string; icon: string; tone: "terra" | "ocean" | "forest" | "danger" }
> = {
  "add-activities": { label: "Addition", icon: "lucide:plus", tone: "terra" },
  "remove-activities": { label: "Removal", icon: "lucide:minus", tone: "danger" },
  reschedule: { label: "Reschedule", icon: "lucide:rotate-cw", tone: "ocean" },
  "optimize-route": { label: "Route", icon: "lucide:arrow-up-right", tone: "ocean" },
  "reorder-activities": { label: "Reorder", icon: "lucide:arrow-down-up", tone: "ocean" },
  "set-accommodation": { label: "Stay", icon: "lucide:bed-double", tone: "forest" },
  "swap-activity": { label: "Swap", icon: "lucide:arrow-left-right", tone: "terra" },
  "move-activity": { label: "Move", icon: "lucide:calendar-arrow-down", tone: "ocean" },
  remember: { label: "Must respect", icon: "lucide:bookmark", tone: "forest" },
}

const kind = computed(() => KINDS[props.proposal.kind])
const dayLabel = computed(() => props.dayLabels[props.proposal.dayId] ?? "This day")
const trip = computed(() => ({ dayLabels: props.dayLabels, mustRespect: props.mustRespect }))

const keys = computed(() => proposalRowKeys(props.proposal))
const pickable = computed(() => keys.value.length > 1)
const chosenKeys = computed(() => tickedKeys(props.proposal, props.day, props.ticked))

const full = computed(() => describeProposal(props.proposal, props.day, dayLabel.value, trip.value))
const chosen = computed(() => {
  const trimmed = trimProposal(props.proposal, chosenKeys.value)
  return trimmed ? describeProposal(trimmed, props.day, dayLabel.value, trip.value) : full.value
})
const noneTicked = computed(
  () => pickable.value && full.value.applicable && chosenKeys.value.length === 0,
)
const applicable = computed(() => canApply(props.proposal, props.day, trip.value, props.ticked))

const applyLabel = computed(() => {
  if (props.state === "applying") return "Applying…"
  return noneTicked.value ? "Choose at least one" : chosen.value.applyLabel
})

const appliedText = computed(() =>
  appliedProposalText(
    (props.kept && trimProposal(props.proposal, props.kept)) || props.proposal,
    dayLabel.value,
    props.dayLabels,
  ),
)

const canUndo = computed(() => props.undoable && !props.superseded && !props.undone)
const undoNote = computed(() => {
  if (props.undone) return ""
  if (props.proposal.kind === "remember") return "Change it in trip settings."
  return props.superseded
    ? `${dayLabel.value} has changed since, so this can't be undone here.`
    : "Undo is only available until you leave the page."
})

const lapsed = computed(() => props.superseded || props.replaced === true)
const asksWhy = computed(() => !lapsed.value && props.proposal.kind !== "remember")
const choosing = ref(false)
const choices = ref<HTMLElement | null>(null)
const notThis = ref<HTMLButtonElement | null>(null)

async function openChoices() {
  choosing.value = true
  await nextTick()
  choices.value?.querySelector<HTMLElement>(".proposal-choice")?.focus()
}

async function closeChoices() {
  choosing.value = false
  await nextTick()
  notThis.value?.focus()
}

function explain() {
  choosing.value = false
  emit("explain")
}

function toggle(key: string) {
  const now = new Set(chosenKeys.value)
  if (!now.delete(key)) now.add(key)
  emit(
    "tick",
    keys.value.filter((k) => now.has(k)),
  )
}
</script>

<template>
  <div class="proposal">
    <template v-if="state === 'applied'">
      <span class="proposal-applied" :class="undone && 'proposal-undone'">
        {{ undone ? "Undone" : "Applied" }}
      </span>
      <p class="mx-3 mb-2 text-sm text-sand-800">{{ appliedText }}</p>
      <button
        v-if="canUndo"
        type="button"
        class="focus-ring mb-1 ml-1 min-h-11 rounded-lg px-2 text-sm text-terra-600 underline underline-offset-2"
        @click="emit('undo')"
      >
        Undo
      </button>
      <p v-else-if="undoNote" class="mx-3 mb-2 text-sm text-sand-600">{{ undoNote }}</p>
    </template>
    <template v-else>
      <div
        class="flex items-center justify-between gap-2 border-b border-dashed border-sand-300/60 px-3 py-1.5"
        :class="proposal.kind === 'remove-activities' && 'proposal-danger'"
      >
        <div class="flex items-center gap-2">
          <span class="proposal-stamp" :data-tone="kind.tone">
            <Icon :name="kind.icon" class="h-3 w-3" />
          </span>
          <span class="text-sm text-sand-700">{{ kind.label }}</span>
        </div>
        <span
          class="shrink-0 rounded-full border border-sand-200 bg-sand-100 px-2 text-sm text-sand-600"
        >
          {{ proposal.kind === "remember" ? "Whole trip" : dayLabel }}
        </span>
      </div>
      <div class="px-3 pb-2.5 pt-2">
        <h4 class="font-display text-[16px] leading-snug text-sand-900">{{ chosen.headline }}</h4>
        <!-- A lapsed card keeps its headline and reason only: its rows would
             compare against a day it never saw. -->
        <template v-if="!lapsed">
          <ul
            v-if="full.rows.length"
            class="mt-2 flex list-none flex-col p-0 text-sm"
            :class="!pickable && 'gap-1.5'"
          >
            <li v-for="(row, i) in full.rows" :key="row.id ?? i">
              <component
                :is="pickable && !row.gone ? 'label' : 'div'"
                class="flex items-start gap-3"
                :class="pickable && ['min-h-11 py-2.5', !row.gone && 'cursor-pointer']"
              >
                <input
                  v-if="pickable"
                  type="checkbox"
                  class="focus-ring mt-0.5 h-5 w-5 shrink-0 accent-(--color-cta)"
                  :class="row.gone && 'invisible'"
                  :checked="chosenKeys.includes(keys[i]!)"
                  :disabled="row.gone || state === 'applying'"
                  @change="toggle(keys[i]!)"
                />
                <span
                  class="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3"
                  :class="
                    row.gone || (pickable && !chosenKeys.includes(keys[i]!))
                      ? 'text-sand-600'
                      : 'text-sand-900'
                  "
                >
                  <span class="min-w-0 break-words" :class="row.gone && 'line-through'">
                    {{ row.name }}
                  </span>
                  <span class="text-sand-600">{{ row.detail }}</span>
                </span>
              </component>
            </li>
          </ul>
          <p v-if="chosen.note" class="mt-2 break-words text-sm text-sand-600">{{ chosen.note }}</p>
          <p v-if="chosen.keeps && !noneTicked" class="mt-2 text-sm text-sand-600">
            {{ chosen.keeps }}
          </p>
        </template>
        <p v-if="proposal.summary" class="mt-2 text-sm leading-snug text-sand-700">
          <span class="font-medium text-sand-900">Why</span> {{ proposal.summary }}
        </p>
        <!-- Shown rather than hidden: the traveler should see what was
             suggested and why it lapsed. -->
        <p v-if="superseded" class="mt-2 text-sm text-sand-600">
          Not applied. {{ dayLabel }} has changed since this was suggested. Ask again for an
          up-to-date version.
        </p>
        <p v-else-if="replaced" class="mt-2 text-sm text-sand-600">
          Replaced by a newer suggestion.
        </p>
        <div
          v-if="choosing && asksWhy"
          ref="choices"
          role="group"
          data-escape-layer
          aria-label="Why not this one?"
          class="mt-2 border-t border-dashed border-sand-300/60 pt-2"
          @keydown.esc.stop.prevent="closeChoices"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="min-w-0 text-sm text-sand-700">Why not? A reason helps the next one.</p>
            <button
              type="button"
              aria-label="Back to this suggestion"
              class="focus-ring grid h-11 w-11 shrink-0 place-items-center rounded-full text-sand-700"
              @click="closeChoices"
            >
              <Icon name="lucide:x" class="h-4 w-4" />
            </button>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="proposal-choice focus-ring" @click="emit('dismiss')">
              Dismiss
            </button>
            <button
              v-for="reason in DISMISS_REASONS"
              :key="reason"
              type="button"
              class="proposal-choice focus-ring"
              @click="emit('dismiss', reason)"
            >
              {{ reason.charAt(0).toUpperCase() + reason.slice(1) }}
            </button>
            <button type="button" class="proposal-choice focus-ring" @click="explain">
              Something else
            </button>
          </div>
        </div>
        <div v-else class="mt-2 flex flex-wrap items-center justify-end gap-2">
          <button
            v-if="asksWhy"
            ref="notThis"
            type="button"
            aria-expanded="false"
            class="focus-ring min-h-11 rounded-full px-3 text-sm text-sand-700"
            :disabled="state === 'applying'"
            @click="openChoices"
          >
            Not this…
          </button>
          <button
            v-else
            type="button"
            class="focus-ring min-h-11 rounded-full px-3 text-sm text-sand-700"
            :disabled="state === 'applying'"
            @click="emit('dismiss')"
          >
            {{ proposal.kind === "remember" ? "Not now" : "Dismiss" }}
          </button>
          <button
            v-if="!lapsed"
            type="button"
            :disabled="!applicable || state === 'applying'"
            class="proposal-apply focus-ring"
            :class="{
              'proposal-apply-danger': proposal.kind === 'remove-activities',
              'proposal-apply-off': !applicable,
            }"
            @click="emit('apply')"
          >
            {{ applyLabel }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.proposal {
  border: 1px solid var(--color-sand-300);
  background: var(--color-sand-50);
  border-radius: 14px;
  overflow: hidden;
  box-shadow:
    0 1px 0 0 rgba(28, 24, 16, 0.04),
    0 6px 18px -10px rgba(28, 24, 16, 0.18);
}
.proposal-choice {
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--color-sand-300);
  border-radius: 9999px;
  font-size: 14px;
  color: var(--color-sand-900);
}
@media (hover: hover) {
  .proposal-choice:hover {
    background: var(--color-sand-100);
  }
}
.proposal-danger {
  background: var(--color-red-50);
  border-color: var(--color-red-200);
}

.proposal-stamp {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 18px;
  width: 18px;
  border-radius: 4px;
  background: var(--color-sand-100);
  border: 1px solid var(--color-sand-300);
  color: var(--color-sand-800);
  transform: rotate(-3deg);
}
.proposal-stamp[data-tone="terra"] {
  background: var(--color-terra-50);
  border-color: var(--color-terra-200);
  color: var(--color-terra-700);
}
.proposal-stamp[data-tone="ocean"] {
  background: var(--color-ocean-50);
  border-color: var(--color-ocean-200);
  color: var(--color-ocean-700);
}
.proposal-stamp[data-tone="forest"] {
  background: var(--color-forest-50);
  border-color: var(--color-forest-200);
  color: var(--color-forest-700);
}
.proposal-stamp[data-tone="danger"] {
  background: var(--color-red-50);
  border-color: var(--color-red-200);
  color: var(--color-red-700);
}

.proposal-apply {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 9999px;
  font-size: 14px;
  font-weight: 500;
  color: white;
  background: var(--color-cta);
  touch-action: manipulation;
}
.proposal-apply:disabled {
  opacity: 0.6;
  cursor: progress;
}
.proposal-apply-danger {
  background: linear-gradient(180deg, #ef4444 0%, #dc2626 100%);
}
/* Off because there is nothing to apply, not because it is working. */
.proposal-apply-off:disabled {
  cursor: not-allowed;
  opacity: 1;
  background: var(--color-sand-300);
  color: var(--color-sand-700);
}

.proposal-applied {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 12px;
  margin: 8px 12px;
  border: 1.5px solid var(--color-forest-500);
  border-radius: 6px;
  color: var(--color-forest-700);
  font-family: var(--font-display);
  font-style: italic;
  font-size: 14px;
  letter-spacing: 0.04em;
  background: var(--color-forest-50);
  transform: rotate(-4deg);
}
.proposal-undone {
  border-color: var(--color-sand-400);
  color: var(--color-sand-700);
  background: var(--color-sand-100);
}
</style>

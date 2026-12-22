<script setup lang="ts">
import type { Proposal } from "~/types/proposal"
import type { CardDay } from "~/utils/proposal-card"

const props = defineProps<{
  proposal: Proposal
  day: CardDay
  dayLabel: string
  ticked?: string[]
  applying: boolean
  locked: boolean
}>()

const emit = defineEmits<{ add: []; discard: []; tick: [keys: string[]] }>()

const { keys, pickable, chosenKeys, full, chosen, noneTicked, applicable, applyLabel, toggle } =
  useProposalChoice(
    () => ({
      proposal: props.proposal,
      day: props.day,
      dayLabel: props.dayLabel,
      trip: {},
      ticked: props.ticked,
      applying: props.applying,
    }),
    (next) => emit("tick", next),
  )
const headingId = useId()
</script>

<template>
  <section
    :aria-labelledby="headingId"
    class="rounded-2xl border-2 border-dashed border-terra-300 bg-white p-4"
  >
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h3 :id="headingId" class="min-w-0 font-display text-lg text-sand-900">
        {{ full.headline }}
      </h3>
      <span class="rounded-full bg-sand-100 px-2.5 py-0.5 text-sm text-sand-700">
        Not saved yet
      </span>
    </div>
    <ProposalRows
      class="mt-2"
      :rows="full.rows"
      :keys="keys"
      :chosen-keys="chosenKeys"
      :pickable="pickable"
      :disabled="applying || locked"
      @toggle="toggle"
    />
    <p v-if="chosen.keeps" class="mt-2 text-sm text-sand-600">{{ chosen.keeps }}</p>
    <div class="mt-3 flex flex-wrap items-center gap-2 sm:justify-end">
      <button
        type="button"
        class="focus-ring min-h-11 rounded-full px-4 text-sm text-sand-700 hover:bg-sand-100 disabled:opacity-60"
        :disabled="applying || locked"
        @click="emit('discard')"
      >
        Discard
      </button>
      <button
        type="button"
        class="focus-ring min-h-11 rounded-full px-5 text-sm font-medium"
        :class="noneTicked ? 'bg-sand-200 text-sand-700' : 'bg-cta text-white disabled:opacity-60'"
        :disabled="!applicable || applying || locked"
        @click="emit('add')"
      >
        {{ applyLabel }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
const props = defineProps<{
  drafting: boolean
  /** The day being drafted, and its place in the round. */
  dayNumber: number
  position: number
  total: number
  cancelling: boolean
  pausing: boolean
  doneText: string
  canRetry: boolean
  /** Drafts from this round still to keep or discard. */
  waiting: number
  keeping: boolean
}>()
const emit = defineEmits<{
  cancel: []
  retry: []
  review: []
  keepAll: []
  dismiss: []
}>()

const text = computed(() => {
  if (!props.drafting) return props.doneText
  if (props.cancelling) return `Stopping after Day ${props.dayNumber}…`
  if (props.pausing) return `Taking a short break, then drafting Day ${props.dayNumber}`
  const place = props.total > 1 ? ` (${props.position} of ${props.total})` : ""
  return `Drafting Day ${props.dayNumber}${place}`
})
const quiet =
  "min-h-11 rounded-full px-4 text-sm text-sand-700 transition hover:bg-sand-100 disabled:opacity-50 focus-ring"
</script>

<template>
  <section
    aria-label="Drafting your days"
    class="rounded-2xl border border-sand-200 bg-white p-3 shadow-sm"
    :class="{ 'sticky top-20 z-20': drafting }"
  >
    <div class="flex items-center gap-2">
      <Icon
        v-if="drafting"
        name="lucide:loader-2"
        class="ml-1 h-4 w-4 shrink-0 animate-spin text-sand-600"
      />
      <p role="status" class="min-w-0 flex-1 px-1 text-sm text-sand-800">{{ text }}</p>
      <button
        v-if="drafting"
        type="button"
        :class="quiet"
        :disabled="cancelling"
        @click="emit('cancel')"
      >
        Cancel
      </button>
      <button
        v-else
        type="button"
        class="inline-flex min-h-11 min-w-11 items-center justify-center self-start rounded-full text-sand-600 transition hover:bg-sand-100 focus-ring"
        aria-label="Close this message"
        :disabled="keeping"
        @click="emit('dismiss')"
      >
        <Icon name="lucide:x" class="h-4 w-4" />
      </button>
    </div>
    <div v-if="!drafting && (canRetry || waiting > 0)" class="mt-2 flex flex-wrap gap-2">
      <button
        v-if="waiting > 0"
        type="button"
        :disabled="keeping"
        class="min-h-11 rounded-full bg-cta px-5 text-sm font-medium text-white transition hover:bg-cta-hover disabled:opacity-50 focus-ring"
        @click="emit('review')"
      >
        {{ waiting === 1 ? "Review the draft" : "Review days" }}
      </button>
      <button
        v-if="waiting > 1"
        type="button"
        :class="quiet"
        :disabled="keeping"
        @click="emit('keepAll')"
      >
        {{ keeping ? "Keeping…" : `Keep all ${waiting}` }}
      </button>
      <button
        v-if="canRetry"
        type="button"
        :class="quiet"
        :disabled="keeping"
        @click="emit('retry')"
      >
        Try again
      </button>
    </div>
  </section>
</template>

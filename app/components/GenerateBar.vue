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
    :class="{ 'sticky top-[var(--app-header-offset,5rem)] z-20': drafting }"
  >
    <div class="flex items-center gap-2">
      <Icon
        v-if="drafting"
        name="lucide:loader-2"
        class="ml-1 h-4 w-4 shrink-0 animate-spin text-sand-600"
      />
      <p role="status" class="min-w-0 flex-1 px-1 text-sm text-sand-800">{{ text }}</p>
      <AppButton v-if="drafting" look="quiet" :disabled="cancelling" @click="emit('cancel')">
        Cancel
      </AppButton>
      <AppButton
        v-else
        look="quiet"
        icon="lucide:x"
        class="self-start"
        label="Close this message"
        :disabled="keeping"
        @click="emit('dismiss')"
      />
    </div>
    <div v-if="!drafting && (canRetry || waiting > 0)" class="mt-2 flex flex-wrap gap-2">
      <AppButton v-if="waiting > 0" look="primary" :disabled="keeping" @click="emit('review')">
        {{ waiting === 1 ? "Review the draft" : "Review days" }}
      </AppButton>
      <AppButton
        v-if="waiting > 1"
        :loading="keeping"
        loading-text="Keeping…"
        @click="emit('keepAll')"
      >
        Keep all {{ waiting }}
      </AppButton>
      <AppButton v-if="canRetry" look="quiet" :disabled="keeping" @click="emit('retry')">
        Try again
      </AppButton>
    </div>
  </section>
</template>

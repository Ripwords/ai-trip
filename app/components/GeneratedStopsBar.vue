<script setup lang="ts">
const props = defineProps<{ stops: number; days: number; undoing: boolean; locked: boolean }>()
const emit = defineEmits<{ undo: []; keep: [] }>()

const summary = computed(() => {
  const stops = `${props.stops} stop${props.stops === 1 ? "" : "s"}`
  const days = `${props.days} day${props.days === 1 ? "" : "s"}`
  return `Added ${stops} across ${days}.`
})
</script>

<template>
  <section
    aria-label="Generated stops"
    class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-4"
  >
    <div class="min-w-0" role="status">
      <p class="text-sm font-semibold text-sand-900">{{ summary }}</p>
      <p class="mt-0.5 text-sm text-sand-600">Undo removes these stops. Credits aren't returned.</p>
    </div>
    <div class="flex shrink-0 gap-2">
      <button
        type="button"
        :disabled="undoing || locked"
        class="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-sand-200 bg-white px-4 text-sm font-medium text-sand-700 transition hover:border-sand-300 hover:bg-sand-50 disabled:opacity-50 focus-ring"
        @click="emit('undo')"
      >
        <Icon
          :name="undoing ? 'lucide:loader-2' : 'lucide:undo-2'"
          class="h-4 w-4"
          :class="{ 'animate-spin': undoing }"
        />
        Undo
      </button>
      <button
        type="button"
        :disabled="undoing"
        class="inline-flex min-h-11 items-center rounded-lg bg-cta px-4 text-sm font-medium text-white transition hover:bg-cta-hover disabled:opacity-50 focus-ring"
        @click="emit('keep')"
      >
        Keep
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { dayNoteView, type TripDayNote } from "#shared/utils/day-notes"

const props = defineProps<{ note: TripDayNote }>()

const view = computed(() => dayNoteView(props.note))
</script>

<template>
  <div class="flex items-start gap-2 text-sm text-sand-600">
    <Icon name="lucide:calendar-heart" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
    <p v-if="view.rest.length === 0" class="min-w-0">{{ view.first }}</p>
    <details v-else class="group min-w-0">
      <summary
        class="focus-ring -my-2 w-fit cursor-pointer list-none rounded-lg py-2 [&::-webkit-details-marker]:hidden"
      >
        {{ view.first }} ·
        <span class="whitespace-nowrap font-medium text-sand-800"
          >{{ view.more > 0 ? `${view.more} more` : "Details"
          }}<Icon
            name="lucide:chevron-down"
            class="ml-0.5 inline-block h-4 w-4 align-text-bottom transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </span>
      </summary>
      <ul class="mt-3 space-y-1">
        <li v-for="line in view.rest" :key="line">{{ line }}</li>
      </ul>
    </details>
  </div>
</template>

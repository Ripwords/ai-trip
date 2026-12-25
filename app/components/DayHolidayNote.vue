<script setup lang="ts">
import { dayNoteLines, type TripDayNote } from "#shared/utils/day-notes"

const props = defineProps<{ note: TripDayNote }>()

const lines = computed(() => dayNoteLines(props.note))
</script>

<template>
  <div class="flex items-start gap-2 text-sm text-sand-600">
    <Icon name="lucide:calendar-heart" class="mt-0.5 h-4 w-4 shrink-0" />
    <ul class="min-w-0 space-y-1">
      <li v-for="line in lines" :key="line">{{ line }}</li>
    </ul>
  </div>
</template>

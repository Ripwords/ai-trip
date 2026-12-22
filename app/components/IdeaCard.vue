<script setup lang="ts">
const props = defineProps<{
  idea: SavedIdea
  days: { id: string; date: string }[]
  activeDayId: string
  busy: boolean
}>()

const emit = defineEmits<{
  delete: []
  promote: [itineraryDayId: string]
}>()

const selectedDayId = ref(props.activeDayId)
watch(
  () => props.activeDayId,
  (dayId) => (selectedDayId.value = dayId),
)

const selectedDay = computed(() => props.days.find((d) => d.id === selectedDayId.value))

const mapsUrl = computed(() => {
  const params = new URLSearchParams({ api: "1", query: props.idea.address ?? props.idea.name })
  if (props.idea.placeId) params.set("query_place_id", props.idea.placeId)
  return `https://www.google.com/maps/search/?${params}`
})
</script>

<template>
  <li class="p-3">
    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <h4 class="text-sm font-semibold text-sand-900 break-words">{{ idea.name }}</h4>
        <p v-if="idea.type" class="text-sm text-sand-600">{{ formatType(idea.type) }}</p>
        <a
          v-if="idea.address"
          :href="mapsUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="focus-ring inline-flex min-h-11 max-w-full items-center rounded text-sm text-ocean-600 underline decoration-ocean-300 underline-offset-2 hover:text-terra-600"
          :aria-label="`Open ${idea.name} in Google Maps`"
        >
          <span class="truncate">{{ idea.address }}</span>
        </a>
      </div>
      <AppButton
        look="quiet-danger"
        icon="lucide:trash-2"
        class="-mr-1 -mt-1 shrink-0"
        :label="`Delete ${idea.name}`"
        :disabled="busy"
        @click="emit('delete')"
      />
    </div>

    <div class="mt-1 flex items-center gap-2">
      <select
        v-if="days.length > 1"
        v-model="selectedDayId"
        :aria-label="`Day for ${idea.name}`"
        class="block min-h-11 min-w-0 flex-1 rounded-lg border border-sand-300 px-2 text-sm input-focus"
      >
        <option v-for="day in days" :key="day.id" :value="day.id">{{ dayLabel(day.date) }}</option>
      </select>
      <AppButton
        class="shrink-0"
        :loading="busy"
        loading-text="Adding…"
        :aria-label="`Add ${idea.name} to ${selectedDay ? dayLabel(selectedDay.date) : 'this day'}`"
        :disabled="!selectedDay"
        @click="emit('promote', selectedDayId)"
      >
        Add to day
      </AppButton>
    </div>
  </li>
</template>

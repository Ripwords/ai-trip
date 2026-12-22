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
      <button
        type="button"
        class="focus-ring -mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sand-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
        :aria-label="`Delete ${idea.name}`"
        :disabled="busy"
        @click="emit('delete')"
      >
        <Icon name="lucide:trash-2" class="h-4 w-4" />
      </button>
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
      <button
        type="button"
        class="focus-ring inline-flex min-h-11 shrink-0 items-center rounded-lg border border-sand-300 bg-white px-4 text-sm font-medium text-sand-800 hover:bg-sand-50 disabled:opacity-50"
        :aria-label="`Add ${idea.name} to ${selectedDay ? dayLabel(selectedDay.date) : 'this day'}`"
        :disabled="busy || !selectedDay"
        @click="emit('promote', selectedDayId)"
      >
        {{ busy ? "Adding…" : "Add to day" }}
      </button>
    </div>
  </li>
</template>

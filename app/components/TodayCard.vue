<script setup lang="ts">
import type { TodayCard } from "~/utils/today-card"

const { card } = defineProps<{ card: TodayCard }>()

const note = computed(() =>
  card.note === "none-planned" ? "Nothing planned today" : "Nothing else planned today",
)

/** A trip page reopens its last tab, which may not be the plan. */
function openOnPlan() {
  sessionStorage.setItem(`trip-${card.tripId}-tab`, "itinerary")
}
</script>

<template>
  <section
    aria-labelledby="today-heading"
    class="relative flex flex-col gap-5 overflow-hidden rounded-2xl border border-sand-200 bg-white p-5 pt-28 sm:min-h-60 sm:items-start sm:justify-between sm:p-6"
  >
    <TravelScene :kind="card.scene" />
    <div class="relative min-w-0 sm:max-w-1/2">
      <h2 id="today-heading" class="font-display text-2xl text-sand-900 sm:text-3xl">
        Today in {{ card.title }}
      </h2>
      <p class="mt-1 text-sm text-sand-600">Day {{ card.dayNumber }} of {{ card.dayCount }}</p>

      <div v-if="card.next" class="mt-4">
        <p class="text-sm font-medium text-sand-600">
          Next<template v-if="card.next.time"> at {{ card.next.time }}</template>
        </p>
        <p class="mt-0.5 text-lg font-medium break-words text-sand-900">{{ card.next.name }}</p>
        <p v-if="card.next.address" class="mt-0.5 line-clamp-2 text-sm text-sand-600">
          {{ card.next.address }}
        </p>
      </div>
      <p v-else class="mt-4 text-base text-sand-700">{{ note }}</p>
    </div>

    <AppButton
      look="primary"
      icon="lucide:calendar-days"
      :to="`/trips/${card.tripId}`"
      @click="openOnPlan"
      class="relative w-full shrink-0 sm:w-auto"
    >
      Open today
    </AppButton>
  </section>
</template>

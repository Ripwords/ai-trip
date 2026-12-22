<script setup lang="ts">
import type { LayoverInfo } from "../composables/useLayoverDetection"
import { formatDuration, layoverFactLine } from "../utils/flight-facts"
import { arrivalDelayMinutes, departureDelayMinutes } from "#shared/utils/flight-times"

const props = defineProps<{
  layover: LayoverInfo
}>()

// Fetch visa status for the layover country to pass to AI tips
const visaStatus = ref<string | null>(null)
if (props.layover.country && !props.layover.retrospective) {
  useFetch("/api/visa/check", {
    query: { destination: props.layover.country },
  }).then(({ data }) => {
    if (data.value) {
      visaStatus.value = (data.value as { visaStatus?: string }).visaStatus ?? null
    }
  })
}

const showAiTips = ref(false)
const aiTipsLoading = ref(false)
const aiTips = ref<{
  recommendation: string
  suggestions: string[]
  transitInfo: string
  returnBy: string
} | null>(null)
const aiError = ref<string | null>(null)
/** Trying again can't help until the limit resets. */
const limitReached = ref(false)

const factLine = computed(() =>
  layoverFactLine({
    scheduledMinutes: props.layover.scheduledMinutes,
    inboundFlightNumber: props.layover.arrivalFlight.flightNumber,
    inboundArrivalDelayMinutes: arrivalDelayMinutes(props.layover.arrivalFlight),
    outboundFlightNumber: props.layover.departureFlight.flightNumber,
    outboundDepartureDelayMinutes: departureDelayMinutes(props.layover.departureFlight),
  }),
)

const recommendationStyle = computed(() => {
  switch (props.layover.recommendation) {
    case "stay":
      return "bg-ocean-50 text-ocean-700"
    case "tight":
      return "bg-amber-50 text-amber-700"
    case "explore":
      return "bg-forest-50 text-forest-700"
    case null:
      return ""
  }
})

const recommendationIcon = computed(() => {
  switch (props.layover.recommendation) {
    case "stay":
      return "lucide:shield"
    case "tight":
      return "lucide:clock"
    case "explore":
      return "lucide:map-pin"
    case null:
      return "lucide:clock"
  }
})

function toggleTips() {
  showAiTips.value = !showAiTips.value
  if (showAiTips.value && !aiTips.value) fetchAiTips()
}

async function fetchAiTips() {
  if (aiTipsLoading.value) return
  aiTipsLoading.value = true
  aiError.value = null

  try {
    const result = await $fetch("/api/ai/layover-tips", {
      method: "POST",
      body: {
        airport: props.layover.airport,
        // Null when the connection length is unknown; the server says so to
        // the model rather than pretending it is 3 hours.
        durationMinutes: props.layover.durationMinutes,
        visaStatus: visaStatus.value,
        // The airport's local wall clock, never the UTC instant: the server
        // buckets time-of-day textually and cannot recover a local hour from a
        // `Z` timestamp (issue #15).
        arrivalTimeLocal: props.layover.arrivalTimeLocal,
      },
    })
    aiTips.value = result
  } catch (err: unknown) {
    const errorData = err as { statusCode?: number; data?: { message?: string } }
    if (errorData.statusCode === 429) {
      limitReached.value = true
      aiError.value = humanMessage(
        errorData.data?.message,
        "You've used all your AI credits for this month.",
      )
    } else {
      aiError.value = "Couldn't load tips."
    }
  } finally {
    aiTipsLoading.value = false
  }
}
</script>

<template>
  <div class="rounded-xl border border-dashed border-sand-300 bg-sand-50/50 p-4">
    <div class="flex flex-wrap items-center gap-3">
      <!-- Clock icon -->
      <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sand-100">
        <Icon name="lucide:clock" class="h-4 w-4 text-sand-500" />
      </div>

      <!-- Main info -->
      <div class="min-w-0 flex-1 basis-40">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm font-semibold text-sand-900">
            <template v-if="layover.durationMinutes === null">
              Connection at {{ layover.airport }}
            </template>
            <template v-else-if="layover.retrospective">
              {{ formatDuration(layover.durationMinutes) }} on the ground at {{ layover.airport }}
            </template>
            <template v-else>
              {{ formatDuration(layover.durationMinutes) }} layover at {{ layover.airport }}
            </template>
          </span>
          <VisaBadge v-if="layover.country" :destination-country="layover.country" />
        </div>
        <p v-if="layover.retrospective && factLine" class="mt-1 text-sm text-sand-600">
          {{ factLine }}
        </p>
        <div v-else-if="!layover.retrospective" class="mt-1 flex flex-wrap items-center gap-2">
          <span
            v-if="layover.durationMinutes !== null"
            class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-sm font-medium"
            :class="recommendationStyle"
          >
            <Icon :name="recommendationIcon" class="h-3 w-3" />
            {{ layover.recommendationLabel }}
          </span>
        </div>
      </div>

      <AppButton
        v-if="!layover.retrospective"
        look="quiet"
        icon="lucide:sparkles"
        :aria-expanded="showAiTips"
        class="shrink-0"
        @click="toggleTips"
      >
        {{ showAiTips ? "Hide tips" : "Layover tips" }}
      </AppButton>
    </div>

    <!-- Expanded AI tips -->
    <div v-if="showAiTips" class="mt-3 border-t border-sand-200 pt-3" aria-live="polite">
      <p v-if="aiTipsLoading" class="text-sm text-sand-600">Finding tips for your layover…</p>
      <div v-else-if="aiError" class="flex flex-wrap items-center justify-between gap-3">
        <p role="alert" class="min-w-0 text-sm text-red-700">{{ aiError }}</p>
        <AppButton v-if="!limitReached" @click="fetchAiTips">Try again</AppButton>
      </div>
      <div v-else-if="aiTips" class="space-y-2 text-sm text-sand-700">
        <p class="font-medium text-sand-900">{{ aiTips.recommendation }}</p>
        <ul class="list-inside list-disc space-y-1">
          <li v-for="(suggestion, idx) in aiTips.suggestions" :key="idx">{{ suggestion }}</li>
        </ul>
        <p v-if="aiTips.transitInfo">
          <span class="font-medium text-sand-900">Getting around:</span> {{ aiTips.transitInfo }}
        </p>
        <p v-if="aiTips.returnBy">
          <span class="font-medium text-sand-900">Head back by:</span> {{ aiTips.returnBy }}
        </p>
      </div>
    </div>
  </div>
</template>

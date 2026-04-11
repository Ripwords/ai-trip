<script setup lang="ts">
import { IonSegment, IonSegmentButton, IonLabel } from "@ionic/vue"

defineProps<{
  modelValue: string
}>()

const emit = defineEmits<{
  "update:modelValue": [value: string]
}>()

const tabs = [
  { value: "overview", label: "Overview", icon: "lucide:layout-dashboard" },
  { value: "itinerary", label: "Itinerary", icon: "lucide:map" },
  { value: "notes", label: "Notes", icon: "lucide:notebook-text" },
  { value: "expenses", label: "Expenses", icon: "lucide:wallet" },
  { value: "reservations", label: "Bookings", icon: "lucide:ticket" },
  { value: "documents", label: "Docs", icon: "lucide:paperclip" },
  { value: "team", label: "Team", icon: "lucide:users" },
  { value: "flights", label: "Flights", icon: "lucide:plane" },
]
</script>

<template>
  <ClientOnly>
    <ion-segment
      :value="modelValue"
      scrollable
      mode="ios"
      @ion-change="(e: CustomEvent) => emit('update:modelValue', e.detail.value as string)"
    >
      <ion-segment-button v-for="tab in tabs" :key="tab.value" :value="tab.value">
        <Icon :name="tab.icon" class="h-4 w-4" />
        <ion-label>{{ tab.label }}</ion-label>
      </ion-segment-button>
    </ion-segment>
    <template #fallback>
      <div class="flex gap-1.5 overflow-x-auto">
        <div
          v-for="tab in tabs"
          :key="tab.value"
          class="flex shrink-0 items-center gap-1.5 rounded-full border border-sand-200 px-3 py-1.5 text-sm text-sand-500"
        >
          <Icon :name="tab.icon" class="h-4 w-4" />
          {{ tab.label }}
        </div>
      </div>
    </template>
  </ClientOnly>
</template>

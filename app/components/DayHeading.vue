<script setup lang="ts">
import type { TravelMode } from "~/utils/travel-modes"

const props = defineProps<{
  day: {
    date: string
    activities: Parameters<typeof daySummary>[0]
    travelSegments?: Parameters<typeof daySummary>[1]
  }
  view: "list" | "map"
  mode: TravelMode
  savingMode?: boolean
  readonly?: boolean
  /** Google Maps directions through the day's stops. */
  directionsUrl?: string | null
}>()
const emit = defineEmits<{ "update:view": [view: "list" | "map"]; "update:mode": [TravelMode] }>()

const summary = computed(() => daySummary(props.day.activities, props.day.travelSegments))
const current = computed(() => TRAVEL_MODES.find((m) => m.value === props.mode) ?? TRAVEL_MODES[0]!)

const VIEWS = [
  { value: "list", label: "List" },
  { value: "map", label: "Map" },
] as const

const menuOpen = ref(false)
const menu = ref<HTMLElement | null>(null)
const opener = ref<HTMLButtonElement | null>(null)

const menuItems = () => [
  ...(menu.value?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []),
]

async function openMenu() {
  menuOpen.value = true
  await nextTick()
  menuItems()
    .find((item) => item.ariaChecked === "true")
    ?.focus()
}
function closeMenu() {
  if (!menuOpen.value) return
  menuOpen.value = false
  opener.value?.focus()
}
function stepMenu(by: number) {
  const items = menuItems()
  const at = items.indexOf(document.activeElement as HTMLElement)
  items[(at + by + items.length) % items.length]?.focus()
}
function choose(mode: TravelMode) {
  closeMenu()
  emit("update:mode", mode)
}
function onFocusOut(event: FocusEvent) {
  if (!menu.value?.contains(event.relatedTarget as Node | null)) menuOpen.value = false
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
    <div class="min-w-0 flex-1">
      <h2 class="font-display text-xl text-sand-900">{{ dayLabel(day.date) }}</h2>
    </div>

    <div
      role="group"
      aria-label="Show this day as"
      class="flex shrink-0 rounded-xl bg-sand-100 p-1 lg:hidden"
    >
      <button
        v-for="option in VIEWS"
        :key="option.value"
        type="button"
        class="min-h-11 rounded-lg px-4 text-sm font-medium transition focus-ring"
        :class="view === option.value ? 'bg-white text-sand-900 shadow-sm' : 'text-sand-600'"
        :aria-pressed="view === option.value"
        @click="emit('update:view', option.value)"
      >
        {{ option.label }}
      </button>
    </div>

    <p v-if="day.activities.length" class="w-full text-sm text-sand-600 lg:order-last">
      {{ summary.text }}
      <span v-if="summary.overlaps" class="font-medium whitespace-nowrap text-amber-800">
        · {{ summary.overlaps }} {{ summary.overlaps === 1 ? "overlap" : "overlaps" }}
      </span>
    </p>

    <div v-if="day.activities.length > 1" class="-ml-3 flex w-full items-center lg:ml-0 lg:w-auto">
      <span
        v-if="readonly"
        class="inline-flex min-h-11 items-center gap-2 px-3 text-sm text-sand-600"
      >
        <Icon :name="current.icon" class="h-4 w-4" />
        {{ current.label }}
      </span>
      <div
        v-else
        ref="menu"
        class="relative"
        @focusout="onFocusOut"
        @keydown.esc.stop="closeMenu"
        @keydown.down.prevent="stepMenu(1)"
        @keydown.up.prevent="stepMenu(-1)"
      >
        <button
          ref="opener"
          type="button"
          :disabled="savingMode"
          class="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-sand-700 transition hover:bg-sand-100 focus-ring disabled:opacity-50"
          aria-haspopup="menu"
          :aria-expanded="menuOpen"
          @click="menuOpen ? closeMenu() : openMenu()"
        >
          <Icon :name="current.icon" class="h-4 w-4" />
          <span class="sr-only">Travel times by</span>
          {{ current.label }}
          <Icon name="lucide:chevron-down" class="h-4 w-4 text-sand-500" />
        </button>
        <div
          v-if="menuOpen"
          role="menu"
          aria-label="Travel times by"
          class="absolute left-0 top-full z-30 mt-1 w-44 rounded-xl border border-sand-200 bg-white p-1 shadow-lg lg:left-auto lg:right-0"
        >
          <button
            v-for="option in TRAVEL_MODES"
            :key="option.value"
            type="button"
            role="menuitemradio"
            tabindex="-1"
            :aria-checked="mode === option.value"
            class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-sand-700 transition hover:bg-sand-100 focus-ring"
            :class="{ 'font-medium text-sand-900': mode === option.value }"
            @click="choose(option.value)"
          >
            <Icon :name="option.icon" class="h-4 w-4 text-sand-500" />
            {{ option.label }}
            <Icon
              v-if="mode === option.value"
              name="lucide:check"
              class="ml-auto h-4 w-4 text-terra-600"
            />
          </button>
        </div>
      </div>

      <a
        v-if="directionsUrl"
        :href="directionsUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-sand-700 transition hover:bg-sand-100 focus-ring"
      >
        <Icon name="lucide:navigation" class="h-4 w-4" />
        Directions
        <span class="sr-only">for this day (opens Google Maps)</span>
      </a>
    </div>
  </div>
</template>

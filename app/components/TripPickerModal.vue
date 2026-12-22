<script setup lang="ts">
import { formatCalendarDate } from "../utils/calendar-date"
import { tripsForFlight } from "../utils/flight-facts"

const props = defineProps<{
  /** The flight being put in a trip, or null while the picker is closed. */
  flight: { flightNumber: string; flightDate: string } | null
}>()

const emit = defineEmits<{
  select: [trip: { id: string; destination: string }]
  close: []
}>()

const open = computed(() => props.flight !== null)

const {
  data: trips,
  error: tripsError,
  execute: loadTrips,
} = useLazyFetch("/api/trips", { immediate: false })

const today = useCalendarToday()
const search = ref("")

const offered = computed(() =>
  props.flight ? tripsForFlight(trips.value ?? [], props.flight.flightDate, today.value) : [],
)
const filtered = computed(() => {
  const q = search.value.toLowerCase().trim()
  return q ? offered.value.filter((t) => t.destination.toLowerCase().includes(q)) : offered.value
})

watch(open, (isOpen) => {
  if (!isOpen) return
  search.value = ""
  loadTrips()
})

function close() {
  emit("close")
}

const panelRef = ref<HTMLElement | null>(null)

useModalA11y(panelRef, {
  isOpen: () => open.value,
  onClose: close,
})

// Freeze the page behind the modal: without this the list underneath scrolls
// under the finger and iOS rubber-bands the whole document.
useBodyScrollLock(() => open.value)
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="duration-150 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="duration-100 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="open" class="fixed inset-0 z-[70] flex items-center justify-center">
        <div class="fixed inset-0 bg-black/40" @click="close" />
        <div
          ref="panelRef"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trip-picker-title"
          tabindex="-1"
          class="relative z-10 mx-4 flex max-h-[85dvh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl"
        >
          <!-- Header -->
          <div class="flex items-center justify-between border-b border-sand-200 px-5 py-4">
            <h2 id="trip-picker-title" class="min-w-0 font-display text-lg text-sand-900">
              Add {{ flight?.flightNumber }} to a trip
            </h2>
            <AppButton look="quiet" icon="lucide:x" label="Close" class="-mr-2" @click="close" />
          </div>

          <div
            v-if="tripsError && !trips"
            role="alert"
            class="flex flex-wrap items-center justify-between gap-3 p-5"
          >
            <p class="min-w-0 text-sm text-sand-700">Couldn't load your trips.</p>
            <AppButton look="primary" @click="loadTrips()">Try again</AppButton>
          </div>

          <p v-else-if="!trips" role="status" class="p-5 text-sm text-sand-600">
            Loading your trips…
          </p>

          <div v-else-if="!offered.length" class="flex flex-col items-center px-5 py-8 text-center">
            <p class="text-sm text-sand-700">
              {{ trips.length ? "No upcoming trips to add this to." : "No trips yet." }}
            </p>
            <AppButton look="primary" icon="lucide:plus" to="/trips/new" class="mt-4">
              Plan a trip
            </AppButton>
          </div>

          <template v-else>
            <div v-if="offered.length > 6" class="px-5 pt-4">
              <label for="trip-picker-search" class="sr-only">Search trips</label>
              <input
                id="trip-picker-search"
                v-model="search"
                type="search"
                placeholder="Search trips"
                class="min-h-11 w-full rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-sm text-sand-900 placeholder:text-sand-600 focus-ring"
              />
            </div>
            <div class="min-h-0 overflow-y-auto px-2 py-3">
              <button
                v-for="trip in filtered"
                :key="trip.id"
                type="button"
                class="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-sand-50 focus-ring"
                @click="emit('select', trip)"
              >
                <span class="min-w-0">
                  <span class="block text-sm font-medium text-sand-900">{{
                    trip.destination
                  }}</span>
                  <span class="block text-sm text-sand-600">
                    {{ formatCalendarDate(trip.startDate) }} to
                    {{ formatCalendarDate(trip.endDate) }}
                  </span>
                </span>
                <Icon
                  name="lucide:chevron-right"
                  class="h-4 w-4 shrink-0 text-sand-500"
                  aria-hidden="true"
                />
              </button>
              <p v-if="!filtered.length" class="px-3 py-6 text-center text-sm text-sand-600">
                No trips match "{{ search }}".
              </p>
            </div>
          </template>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { humanMessage } from "../utils/human-message"

const props = defineProps<{ open: boolean; token: string; dayCount: number; destination: string }>()
const emit = defineEmits<{ close: [] }>()

const panel = ref<HTMLElement | null>(null)
const isOpen = computed(() => props.open)
useModalA11y(panel, { isOpen, onClose: () => emit("close") })
useBodyScrollLock(isOpen)

const today = useCalendarToday()
const startDate = ref("")
const busy = ref(false)
const error = ref<string | null>(null)

watch(isOpen, (open) => {
  if (open) {
    error.value = null
    if (!startDate.value) startDate.value = today.value
  }
})

const endDate = computed(() => {
  if (!startDate.value) return ""
  const d = new Date(`${startDate.value}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + props.dayCount - 1)
  return d.toISOString().slice(0, 10)
})

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })

async function copy() {
  if (!startDate.value) return
  busy.value = true
  error.value = null
  try {
    const { tripId } = await $fetch<{ tripId: string }>(`/api/shared/${props.token}/copy`, {
      method: "POST",
      body: { startDate: startDate.value },
    })
    await navigateTo(`/trips/${tripId}`)
  } catch (e: unknown) {
    const err = e as { data?: { message?: string } }
    error.value = humanMessage(err.data?.message, "Couldn't copy this trip. Please try again.")
  } finally {
    busy.value = false
  }
}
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
      <div v-if="open" class="fixed inset-0 z-[80] flex items-center justify-center">
        <div class="fixed inset-0 bg-black/40" @click="emit('close')" />
        <form
          ref="panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="copy-trip-title"
          tabindex="-1"
          class="relative z-10 mx-4 w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl"
          @submit.prevent="copy"
        >
          <h3 id="copy-trip-title" class="font-display text-lg text-sand-900">
            Copy {{ destination }}
          </h3>
          <p class="mt-2 text-sm text-sand-600">
            You get your own editable copy of every day and place. Notes, costs, hotels and bookings
            stay with the original.
          </p>

          <label for="copy-trip-start" class="mt-4 block text-sm font-medium text-sand-700">
            Your first day
          </label>
          <input
            id="copy-trip-start"
            v-model="startDate"
            type="date"
            required
            class="mt-1 min-h-11 w-full rounded-lg border border-sand-200 bg-white px-3 text-sm text-sand-900 input-focus"
          />
          <p v-if="endDate" class="mt-2 text-sm text-sand-600">
            {{ dayCount }} {{ dayCount === 1 ? "day" : "days" }}: {{ formatDate(startDate) }} to
            {{ formatDate(endDate) }}
          </p>
          <p v-if="error" role="alert" class="mt-3 text-sm text-red-600">{{ error }}</p>

          <div class="mt-5 flex justify-end gap-3">
            <button
              type="button"
              class="min-h-11 rounded-lg border border-sand-300 px-4 py-2 text-sm font-medium text-sand-700 transition hover:bg-sand-50 focus-ring"
              @click="emit('close')"
            >
              Cancel
            </button>
            <button
              type="submit"
              :disabled="busy || !startDate"
              class="min-h-11 rounded-lg bg-cta px-4 py-2 text-sm font-medium text-white transition hover:bg-cta-hover focus-ring disabled:opacity-50"
            >
              {{ busy ? "Copying…" : "Copy trip" }}
            </button>
          </div>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>

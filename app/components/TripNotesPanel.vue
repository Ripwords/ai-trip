<script setup lang="ts">
const props = defineProps<{
  tripId: string
  notes: string | null
  /** Viewers read the notes; the server refuses their writes anyway. */
  readonly?: boolean
}>()

const emit = defineEmits<{
  /** The text now stored, so the page's copy of the trip stays current. */
  saved: [notes: string | null]
}>()

const value = ref(props.notes ?? "")
const saved = ref(false)
const toast = useToast()

const textareaId = useId()

watch(
  () => props.notes,
  (n) => {
    value.value = n ?? ""
  },
)

async function handleBlur() {
  // An unchanged blur must not save: it would write this panel's copy back over
  // whatever is stored now.
  if (!noteChanged(props.notes, value.value)) return
  const tripNotes = normalizeNote(value.value)
  try {
    await $fetch(`/api/trips/${props.tripId}`, {
      method: "PUT",
      body: { tripNotes },
    })
    emit("saved", tripNotes)
    saved.value = true
    setTimeout(() => {
      saved.value = false
    }, 2000)
  } catch (e: unknown) {
    console.error("Failed to save notes:", e)
    toast.error("Couldn't save the trip notes. Please try again.")
  }
}
</script>

<template>
  <div class="rounded-2xl border border-sand-200 bg-white p-4 sm:p-6">
    <div class="flex items-center justify-between">
      <label v-if="!readonly" :for="textareaId" class="text-base font-semibold text-sand-900"
        >Trip notes</label
      >
      <h3 v-else class="text-base font-semibold text-sand-900">Trip notes</h3>
      <span role="status" aria-live="polite" class="text-sm text-forest-700 transition">
        <template v-if="saved">Saved</template>
      </span>
    </div>
    <template v-if="readonly">
      <!-- Text sits flush against the tags: pre-wrap would render template
           indentation as leading whitespace. -->
      <p v-if="notes" class="mt-2 whitespace-pre-wrap break-words text-sm text-sand-700">
        {{ notes }}
      </p>
      <p v-else class="mt-2 text-sm text-sand-600">No trip notes yet.</p>
    </template>
    <textarea
      v-else
      :id="textareaId"
      v-model="value"
      rows="6"
      placeholder="Door codes, bookings, things to remember…"
      class="mt-2 block w-full rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
      @blur="handleBlur"
    />
  </div>
</template>

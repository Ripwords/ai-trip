<script setup lang="ts">
const props = defineProps<{ notes: string | null; readonly?: boolean }>()
const emit = defineEmits<{ save: [notes: string | null] }>()

// The textarea edits a local draft; the prop is only the last saved value. A
// blur that changed nothing must not save, or a stale draft could write an old
// note back over a newer one.
const draft = ref(props.notes ?? "")
watch(
  () => props.notes,
  (saved) => (draft.value = saved ?? ""),
)

const editing = ref(false)
// An unsaved draft stays on screen, so a failed save never hides what was typed.
const editorOpen = computed(
  () => !props.readonly && (editing.value || noteChanged(props.notes, draft.value)),
)
const field = ref<HTMLTextAreaElement | null>(null)
const opener = ref<HTMLButtonElement | null>(null)

// The editor closes only once the save lands, so focus goes back then.
let returnFocus = false
watch(
  editorOpen,
  (isOpen) => {
    if (!isOpen && returnFocus) opener.value?.focus()
    returnFocus = false
  },
  { flush: "post" },
)

async function open() {
  editing.value = true
  await nextTick()
  field.value?.focus()
}
function save() {
  if (noteChanged(props.notes, draft.value)) emit("save", normalizeNote(draft.value))
}
function done() {
  returnFocus = true
  save()
  editing.value = false
}
function onBlur() {
  save()
  editing.value = false
}
</script>

<template>
  <div v-if="editorOpen" class="flex flex-col items-start gap-1">
    <textarea
      ref="field"
      v-model="draft"
      placeholder="Dietary needs, booking codes, reminders"
      aria-label="Note for this day"
      rows="3"
      class="block w-full rounded-lg border border-sand-200 bg-white px-3 py-2 text-base text-sand-800 placeholder:text-sand-500 input-focus sm:text-sm"
      @focus="editing = true"
      @blur="onBlur"
      @keydown.esc.stop="done"
    />
    <button
      type="button"
      class="min-h-11 rounded-lg px-3 text-sm font-medium text-sand-700 transition hover:bg-sand-100 focus-ring"
      @mousedown.prevent
      @click="done"
    >
      Save note
    </button>
  </div>

  <div v-else-if="notes" class="flex items-start gap-3">
    <Icon name="lucide:sticky-note" class="mt-3.5 h-4 w-4 shrink-0 text-sand-500" />
    <p class="min-w-0 flex-1 py-3 text-sm break-words whitespace-pre-line text-sand-700">
      <span class="sr-only">Note for this day:</span>
      {{ notes }}
    </p>
    <button
      v-if="!readonly"
      ref="opener"
      type="button"
      class="min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-sand-700 transition hover:bg-sand-100 focus-ring"
      @click="open"
    >
      Edit <span class="sr-only">note</span>
    </button>
  </div>

  <button
    v-else-if="!readonly"
    ref="opener"
    type="button"
    class="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-sand-700 transition hover:bg-sand-100 focus-ring"
    @click="open"
  >
    <Icon name="lucide:plus" class="h-4 w-4" />
    Add a note
  </button>
</template>

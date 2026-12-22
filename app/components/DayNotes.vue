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
const opener = ref<{ focus: () => void } | null>(null)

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
    <AppButton @mousedown.prevent @click="done"> Save note </AppButton>
  </div>

  <div v-else-if="notes" class="flex items-start gap-3">
    <Icon name="lucide:sticky-note" class="mt-3.5 h-4 w-4 shrink-0 text-sand-500" />
    <p class="min-w-0 flex-1 py-3 text-sm break-words whitespace-pre-line text-sand-700">
      <span class="sr-only">Note for this day:</span>
      {{ notes }}
    </p>
    <AppButton v-if="!readonly" ref="opener" look="quiet" class="shrink-0" @click="open">
      Edit <span class="sr-only">note</span>
    </AppButton>
  </div>

  <AppButton v-else-if="!readonly" ref="opener" look="quiet" icon="lucide:plus" @click="open">
    Add a note
  </AppButton>
</template>

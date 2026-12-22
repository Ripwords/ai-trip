<script setup lang="ts">
import { MUST_RESPECT_MAX } from "#shared/utils/must-respect"

const props = defineProps<{ id: string }>()
const text = defineModel<string>({ required: true })
/** The person is done typing: the field lost focus, or closed under them. */
const emit = defineEmits<{ commit: [text: string] }>()

let committed = text.value
function commit() {
  const next = text.value.trim()
  if (next === committed.trim()) return
  committed = next
  emit("commit", next)
}
watch(text, (value) => {
  if (document.activeElement?.id !== props.id) committed = value
})
onBeforeUnmount(commit)

const left = computed(() => MUST_RESPECT_MAX - text.value.length)
</script>

<template>
  <div>
    <label :for="id" class="block text-sm font-medium text-sand-700">Must respect</label>
    <textarea
      :id="id"
      v-model="text"
      rows="3"
      :maxlength="MUST_RESPECT_MAX"
      placeholder="e.g. Vegetarian, no stairs, kids in bed by 8"
      class="input-focus mt-1.5 block w-full rounded-lg border border-sand-200 bg-sand-50/50 px-3 py-2 text-base sm:text-sm"
      :aria-describedby="`${id}-help`"
      @change="commit"
    />
    <p :id="`${id}-help`" class="mt-1.5 text-sm text-sand-600">
      Every AI suggestion has to meet these.
      <span v-if="left <= 50" role="status">{{ left }} characters left.</span>
    </p>
  </div>
</template>

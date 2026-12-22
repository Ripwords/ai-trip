<script setup lang="ts">
import type { PlaceResult } from "~/composables/usePlaceSearch"

const props = defineProps<{
  placeholder?: string
  /** Matches near here rank first. */
  near?: { lat: number; lng: number } | null
}>()

const emit = defineEmits<{
  select: [place: PlaceResult]
}>()

const { query, results, status, retry } = usePlaceSearch(() => props.near ?? null)
const showDropdown = ref(false)
const wrapper = ref<HTMLElement | null>(null)
const input = ref<HTMLInputElement | null>(null)
const listboxId = "place-search-listbox"

function handleSelect(place: PlaceResult) {
  emit("select", place)
  query.value = ""
  results.value = []
  showDropdown.value = false
  reset()
}

const { activeIndex, onKeydown, reset } = useListboxNav({
  itemCount: () => (showDropdown.value ? results.value.length : 0),
  onSelect: (index) => {
    const place = results.value[index]
    if (place) handleSelect(place)
  },
  onClose: () => {
    showDropdown.value = false
  },
})

function handleClickOutside(e: MouseEvent) {
  if (wrapper.value && !wrapper.value.contains(e.target as Node)) {
    showDropdown.value = false
  }
}

onMounted(() => {
  document.addEventListener("click", handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener("click", handleClickOutside)
})

watch(results, (val) => {
  if (val.length > 0) showDropdown.value = true
})

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div ref="wrapper" class="relative">
    <div class="relative">
      <Icon
        name="lucide:search"
        class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sand-400 peer-focus:text-terra-500"
      />
      <input
        ref="input"
        v-model="query"
        type="text"
        role="combobox"
        :aria-label="placeholder || 'Search for a place'"
        :aria-expanded="showDropdown && results.length > 0"
        :aria-controls="listboxId"
        :aria-activedescendant="activeIndex >= 0 ? `place-option-${activeIndex}` : undefined"
        aria-autocomplete="list"
        :placeholder="placeholder || 'Search for a place...'"
        class="peer block min-h-11 w-full rounded-lg border border-sand-300 py-2 pl-9 pr-3 text-sm input-focus"
        @focus="showDropdown = results.length > 0"
        @keydown="onKeydown"
      />
      <Icon
        v-if="status === 'searching'"
        name="lucide:loader"
        class="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-sand-400"
      />
    </div>

    <div
      v-if="status === 'failed' || (status === 'done' && !results.length)"
      role="status"
      class="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-sand-600"
    >
      <template v-if="status === 'failed'">
        The search didn't work.
        <button
          type="button"
          class="min-h-11 rounded-lg px-2 font-medium text-sand-800 underline focus-ring"
          @click="retry"
        >
          Try again
        </button>
      </template>
      <template v-else>No match for "{{ query.trim() }}".</template>
    </div>

    <div
      v-if="showDropdown && results.length > 0"
      :id="listboxId"
      role="listbox"
      class="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-sand-200 bg-white shadow-xl"
    >
      <button
        v-for="(place, index) in results"
        :id="`place-option-${index}`"
        :key="place.placeId"
        type="button"
        role="option"
        :aria-selected="index === activeIndex"
        class="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-sand-100"
        :class="index === activeIndex ? 'bg-sand-100' : ''"
        @click="handleSelect(place)"
      >
        <Icon name="lucide:map-pin" class="mt-0.5 h-4 w-4 shrink-0 text-sand-400" />
        <div class="min-w-0">
          <p class="text-sm font-medium text-sand-900 truncate">{{ place.name }}</p>
          <p v-if="place.formattedAddress" class="text-sm text-sand-600 truncate">
            {{ place.formattedAddress }}
          </p>
        </div>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ icon: string; label: string; loading?: boolean }>()
const open = defineModel<boolean>("open", { required: true })

const root = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const opener = ref<{ focus: () => void } | null>(null)

// Runs before the panel leaves the page, while it still holds the focus.
watch(open, (isOpen) => {
  if (!isOpen && panel.value?.contains(document.activeElement)) opener.value?.focus()
})

function onEscape(event: KeyboardEvent) {
  if (!open.value) return
  event.stopPropagation()
  open.value = false
}

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget
  if (next instanceof Node && !root.value?.contains(next)) open.value = false
}

function onPointerDown(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) open.value = false
}

onMounted(() => document.addEventListener("pointerdown", onPointerDown))
onBeforeUnmount(() => document.removeEventListener("pointerdown", onPointerDown))
</script>

<template>
  <div ref="root" class="relative" @keydown.esc="onEscape" @focusout="onFocusOut">
    <AppButton
      ref="opener"
      look="quiet"
      :icon="icon"
      :label="label"
      :loading="loading"
      :aria-expanded="open"
      @click="open = !open"
    />
    <Transition
      enter-active-class="duration-150 ease-out"
      enter-from-class="opacity-0 scale-95"
      enter-to-class="opacity-100 scale-100"
      leave-active-class="duration-100 ease-in"
      leave-from-class="opacity-100 scale-100"
      leave-to-class="opacity-0 scale-95"
    >
      <div
        v-if="open"
        ref="panel"
        class="absolute right-0 top-full z-20 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-sand-200 bg-white p-1 shadow-lg"
      >
        <slot />
      </div>
    </Transition>
  </div>
</template>

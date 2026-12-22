<script setup lang="ts">
defineProps<{ icon: string; label: string; loading?: boolean }>()
const open = defineModel<boolean>("open", { required: true })

const root = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const opener = ref<{ focus: () => void } | null>(null)

const upward = ref(false)

watch(
  open,
  (isOpen) => {
    if (!isOpen || !root.value || !panel.value) return
    const bar = document.querySelector("[data-bottom-bar]")?.getBoundingClientRect()
    upward.value = opensUpward({
      opener: root.value.getBoundingClientRect(),
      panelHeight: panel.value.offsetHeight + 8,
      top: document.querySelector("header")?.getBoundingClientRect().bottom ?? 0,
      bottom: bar?.height ? bar.top : window.innerHeight,
    })
  },
  { flush: "post" },
)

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
        class="absolute right-0 z-20 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-sand-200 bg-white p-1 shadow-lg"
        :class="upward ? 'bottom-full mb-1' : 'top-full mt-1'"
      >
        <slot />
      </div>
    </Transition>
  </div>
</template>

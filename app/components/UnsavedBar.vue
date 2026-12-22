<script setup lang="ts">
const emit = defineEmits<{ keep: []; discard: [] }>()

const keepRef = ref<HTMLButtonElement | null>(null)
let cameFrom: HTMLElement | null = null

onMounted(() => {
  cameFrom = document.activeElement as HTMLElement | null
  keepRef.value?.focus()
})

async function keep() {
  emit("keep")
  await nextTick()
  cameFrom?.focus()
}
</script>

<template>
  <div
    class="flex flex-wrap items-center justify-end gap-3 border-t border-sand-100 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6"
  >
    <p role="alert" class="min-w-0 flex-1 text-sm font-medium text-sand-900">
      Discard what you typed?
    </p>
    <div class="flex gap-3">
      <button
        type="button"
        class="inline-flex min-h-11 items-center rounded-lg border border-sand-300 px-4 text-sm font-medium text-red-700 hover:bg-sand-50 focus-ring"
        @click="emit('discard')"
      >
        Discard
      </button>
      <button
        ref="keepRef"
        type="button"
        class="inline-flex min-h-11 items-center rounded-lg bg-cta px-4 text-sm font-medium text-white hover:bg-cta-hover focus-ring"
        @click="keep"
      >
        Keep editing
      </button>
    </div>
  </div>
</template>

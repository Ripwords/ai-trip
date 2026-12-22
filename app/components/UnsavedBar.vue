<script setup lang="ts">
const emit = defineEmits<{ keep: []; discard: [] }>()

const keepRef = ref<{ focus: () => void } | null>(null)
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
      <AppButton look="quiet-danger" @click="emit('discard')">Discard</AppButton>
      <AppButton ref="keepRef" look="primary" @click="keep">Keep editing</AppButton>
    </div>
  </div>
</template>

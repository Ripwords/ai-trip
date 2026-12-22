<script setup lang="ts">
const { $installApp } = useNuxtApp()
const available = computed(() => $installApp?.available.value ?? false)
const install = () => $installApp?.open()
</script>

<template>
  <ClientOnly>
    <div
      v-if="available"
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-6"
    >
      <div class="min-w-0">
        <h2 class="text-sm font-semibold text-sand-900">Install Plantrip</h2>
        <p class="mt-1 text-sm text-sand-600">Opens full screen, straight from your home screen.</p>
      </div>
      <AppButton icon="lucide:download" @click="install">Install</AppButton>
    </div>
  </ClientOnly>
</template>

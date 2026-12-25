<script setup lang="ts">
const offline = useOffline()
const savedCopy = useSavedCopy()
function reload() {
  window.location.reload()
}
</script>

<template>
  <div role="status">
    <div
      v-if="offline || savedCopy"
      class="flex items-center justify-center gap-2 border-b border-sand-200 bg-sand-100 px-4 py-2 text-sm text-sand-800"
    >
      <template v-if="offline">
        <Icon name="lucide:wifi-off" class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="min-w-0">You're offline. Trips show as you last saw them.</span>
      </template>
      <template v-else>
        <span class="min-w-0"
          >You're seeing a saved copy.
          {{
            savedCopy === "ready" ? "Updated details are ready." : "Your connection is slow."
          }}</span
        >
        <AppButton class="shrink-0" @click="reload">Reload</AppButton>
      </template>
    </div>
  </div>
</template>

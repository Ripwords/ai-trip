<script setup lang="ts">
const offline = useOffline()
</script>

<template>
  <div role="status">
    <p
      v-if="offline"
      class="flex items-center justify-center gap-2 border-b border-sand-200 bg-sand-100 px-4 py-2 text-sm text-sand-800"
    >
      <Icon name="lucide:wifi-off" class="h-4 w-4 shrink-0" aria-hidden="true" />
      <span class="min-w-0"
        >Some details may come from a saved copy. Reload when you have a good connection.</span
      >
    </p>
  </div>
</template>

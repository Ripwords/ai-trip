<script setup lang="ts">
function skip() {
  document.getElementById("main")?.focus()
}
</script>

<template>
  <a
    href="#main"
    class="fixed top-3 left-3 z-[110] -translate-y-24 rounded-full bg-cta px-4 py-3 text-sm font-medium text-white focus:translate-y-0 focus-ring"
    @click.prevent="skip"
  >
    Skip to content
  </a>
</template>

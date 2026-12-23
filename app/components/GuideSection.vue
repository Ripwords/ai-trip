<script setup lang="ts">
defineProps<{ heading: string }>()
</script>

<template>
  <section class="guide-section">
    <h2 class="font-display text-2xl text-balance text-sand-900 sm:text-3xl">{{ heading }}</h2>
    <slot />
  </section>
</template>

<style scoped>
.guide-section + .guide-section {
  margin-top: 3.5rem;
}

.guide-section :slotted(p) {
  margin-top: 1rem;
  line-height: 1.7;
  color: var(--color-sand-700);
}

.guide-section :slotted(ul),
.guide-section :slotted(ol) {
  margin-top: 1rem;
  padding-left: 1.25rem;
  line-height: 1.7;
  color: var(--color-sand-700);
}

.guide-section :slotted(ul) {
  list-style: disc;
}

.guide-section :slotted(ol) {
  list-style: decimal;
}

.guide-section :slotted(li + li) {
  margin-top: 0.625rem;
}

.guide-section :slotted(li)::marker {
  color: var(--color-terra-600);
}

.guide-section :slotted(strong) {
  color: var(--color-sand-900);
}

.guide-section :slotted(a) {
  color: var(--color-terra-700);
  text-decoration: underline;
  text-underline-offset: 4px;
}
</style>

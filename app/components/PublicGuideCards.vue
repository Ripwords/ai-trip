<script setup lang="ts">
import { GUIDES } from "#shared/utils/public-site"

const props = defineProps<{ exclude?: string }>()
const guides = computed(() => GUIDES.filter((guide) => guide.path !== props.exclude))
</script>

<template>
  <ul class="grid gap-4" :class="guides.length === 2 ? 'sm:grid-cols-2' : 'md:grid-cols-3'">
    <li v-for="guide in guides" :key="guide.path">
      <NuxtLink
        :to="guide.path"
        class="focus-ring group flex h-full flex-col rounded-2xl border border-sand-200/80 bg-white p-6 shadow-lg shadow-sand-900/5 transition hover:border-terra-300"
      >
        <span class="flex items-center justify-between gap-3">
          <span class="min-w-0 font-display text-xl text-sand-900">{{ guide.name }}</span>
          <Icon
            name="lucide:arrow-right"
            class="h-4 w-4 shrink-0 text-terra-600 transition group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
        <span class="mt-2 text-sm leading-relaxed text-sand-600">{{ guide.teaser }}</span>
      </NuxtLink>
    </li>
  </ul>
</template>

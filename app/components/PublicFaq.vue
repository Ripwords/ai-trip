<script setup lang="ts">
import type { Faq } from "#shared/utils/public-site"

const props = defineProps<{ items: readonly Faq[] }>()

// The structured data comes from the same items as the text below, because
// marking up answers a visitor cannot see breaks Google's guidelines.
useSchemaOrg([
  defineWebPage({ "@type": "FAQPage" }),
  ...props.items.map(({ question, answer }) =>
    defineQuestion({ name: question, acceptedAnswer: answer }),
  ),
])
</script>

<template>
  <div class="grid gap-x-16 gap-y-10 md:grid-cols-2">
    <div v-for="item in items" :key="item.question">
      <h3 class="text-base font-semibold text-sand-900">{{ item.question }}</h3>
      <p class="mt-2 text-base leading-relaxed text-sand-600">{{ item.answer }}</p>
    </div>
  </div>
</template>

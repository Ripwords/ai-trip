<script setup lang="ts">
import { recapHeadline, type YearRecap } from "#shared/utils/recap"

definePageMeta({ layout: "default" })

interface SharedRecap {
  recap: YearRecap
  displayName: string | null
  version: number
}

const route = useRoute()
const token = computed(() => String(route.params.token))
const { data, error } = await useFetch<SharedRecap>(() => `/api/recap/shared/${token.value}`)

const headline = computed(() =>
  data.value ? recapHeadline(data.value.recap, data.value.displayName) : "",
)
const description = computed(() => {
  const r = data.value?.recap
  if (!r) return "A year of travel, planned with Plantrip."
  const countries = `${r.countries.length} ${r.countries.length === 1 ? "country" : "countries"}`
  const trips = `${r.trips} ${r.trips === 1 ? "trip" : "trips"}`
  return `${countries}, ${trips} and ${r.distanceKm.toLocaleString("en-US")} km flown. Planned with Plantrip.`
})

// Crawlers need an absolute image URL; the version in the path makes them refetch after a re-share.
const origin = useRequestURL().origin
const ogImage = computed(() =>
  data.value ? `${origin}/api/recap/shared/${token.value}/og-${data.value.version}.png` : undefined,
)

useSeoMeta({
  title: () => (data.value ? headline.value : "Recap not found"),
  description,
  ogTitle: headline,
  ogDescription: description,
  ogImage,
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: headline,
  twitterCard: "summary_large_image",
  robots: "noindex, nofollow",
})
</script>

<template>
  <div class="mx-auto max-w-2xl space-y-6 px-4 py-8">
    <div v-if="error || !data" class="rounded-2xl border border-sand-200 bg-white p-6">
      <h1 class="font-display text-2xl text-sand-900">This recap isn't shared any more</h1>
      <p class="mt-2 text-sm text-sand-600">Whoever shared it has turned the link off.</p>
    </div>

    <template v-else>
      <RecapCard :recap="data.recap" :headline="headline" />

      <div class="flex flex-wrap items-center gap-3">
        <NuxtLink
          to="/"
          class="flex min-h-11 items-center gap-1.5 rounded-lg bg-cta px-4 text-sm font-medium text-white transition hover:bg-cta-hover focus-ring"
        >
          <Icon name="lucide:plane-takeoff" class="h-4 w-4" />
          Plan your next trip on Plantrip
        </NuxtLink>
        <a
          :href="`/api/recap/shared/${token}/story.png`"
          download
          class="flex min-h-11 items-center gap-1.5 rounded-lg border border-sand-200 px-4 text-sm font-medium text-sand-700 transition hover:border-sand-300 focus-ring"
        >
          <Icon name="lucide:download" class="h-4 w-4" />
          Save image
        </a>
      </div>
    </template>
  </div>
</template>

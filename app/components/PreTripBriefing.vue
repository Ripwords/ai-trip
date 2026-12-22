<script setup lang="ts">
import type { BriefingChip, BriefingSignal, PreTripBriefing } from "../utils/dashboard-briefing"

defineProps<{
  briefing: PreTripBriefing
}>()

const NuxtLink = resolveComponent("NuxtLink")

function chipClass(chip: BriefingChip): string {
  if (chip.tone === "warn") {
    return "border-amber-100 bg-amber-50 text-amber-700"
  }
  if (chip.tone === "good") {
    return "border-forest-100 bg-forest-50 text-forest-700"
  }
  return "border-sand-200 bg-white/75 text-sand-700 dark:bg-white/10 dark:text-sand-800"
}

function signalClass(signal: BriefingSignal): string {
  if (signal.tone === "warn") {
    return "bg-amber-50 hover:bg-amber-100/70 dark:bg-amber-100/80 dark:hover:bg-amber-200/70"
  }
  if (signal.tone === "good") {
    return "bg-forest-50 hover:bg-forest-100/70 dark:bg-forest-100/80 dark:hover:bg-forest-200/70"
  }
  return "border border-sand-200 bg-white hover:border-sand-300"
}

function iconClass(signal: BriefingSignal): string {
  if (signal.tone === "warn") return "bg-amber-100 text-amber-700"
  if (signal.tone === "good") return "bg-forest-100 text-forest-700"
  return "bg-terra-50 text-terra-700"
}
</script>

<template>
  <section class="grid gap-3 lg:grid-cols-[minmax(0,1.32fr)_minmax(260px,0.68fr)]">
    <NuxtLink
      :to="`/trips/${briefing.tripId}`"
      class="briefing-hero-surface group relative min-h-[230px] overflow-hidden rounded-2xl p-5 transition hover:shadow-xl hover:shadow-sand-900/10 sm:p-6"
    >
      <div class="briefing-orbit absolute -bottom-16 -right-12 h-48 w-48 rounded-full" />
      <div class="relative z-10 flex h-full flex-col">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-sand-600">
              {{ briefing.journeyLabel }}
            </p>
            <h2 class="mt-2 font-display text-3xl leading-none text-sand-900 sm:text-4xl">
              {{ briefing.destination }}
              <span class="text-sand-500">
                <template v-if="briefing.daysUntil === 0">today</template>
                <template v-else-if="briefing.daysUntil === 1">tomorrow</template>
                <template v-else>in {{ briefing.daysUntil }} days</template>
              </span>
            </h2>
            <p class="mt-2 flex flex-wrap items-center gap-x-1 text-sm text-sand-600">
              <NuxtTime
                :datetime="briefing.startDate + 'T00:00:00Z'"
                time-zone="UTC"
                locale="en-US"
                weekday="short"
                month="short"
                day="numeric"
              />
              <span class="mx-1 text-sand-300">-</span>
              <NuxtTime
                :datetime="briefing.endDate + 'T00:00:00Z'"
                time-zone="UTC"
                locale="en-US"
                weekday="short"
                month="short"
                day="numeric"
              />
            </p>
          </div>
          <div
            class="rounded-full bg-white/75 px-3 py-1 text-sm font-medium text-sand-700 shadow-sm backdrop-blur dark:bg-white/10 dark:text-sand-800"
          >
            Depart
            <NuxtTime
              :datetime="briefing.departureDate + 'T00:00:00Z'"
              time-zone="UTC"
              locale="en-US"
              month="short"
              day="numeric"
            />
          </div>
        </div>

        <p
          v-if="briefing.summary"
          class="mt-5 max-w-2xl text-sm leading-6 text-sand-700 sm:text-[15px]"
        >
          {{ briefing.summary }}
        </p>

        <div v-if="briefing.chips.length" class="mt-auto flex flex-wrap gap-2 pt-8">
          <span
            v-for="chip in briefing.chips"
            :key="chip.label"
            class="inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium backdrop-blur"
            :class="chipClass(chip)"
          >
            {{ chip.label }}
          </span>
        </div>
      </div>
    </NuxtLink>

    <ul class="grid gap-2 sm:gap-3">
      <li v-for="signal in briefing.signals" :key="signal.key">
        <component
          :is="signal.to ? NuxtLink : 'div'"
          :to="signal.to"
          class="group flex min-h-[72px] items-center gap-3 rounded-2xl px-4 py-3 transition"
          :class="[signalClass(signal), signal.to ? 'focus-ring' : '']"
        >
          <span
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            :class="iconClass(signal)"
          >
            <Icon :name="signal.icon" class="h-4 w-4" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1 text-sm">
            <span class="block font-semibold text-sand-900">{{ signal.title }}</span>
            <span class="mt-0.5 block text-sand-600">{{ signal.detail }}</span>
          </span>
          <Icon
            v-if="signal.to"
            name="lucide:chevron-right"
            class="h-4 w-4 shrink-0 text-sand-500 transition group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </component>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.briefing-hero-surface {
  background: var(--color-card);
  border: 1px solid var(--color-sand-200);
  box-shadow:
    0 1px 2px rgba(28, 24, 16, 0.06),
    0 2px 8px rgba(28, 24, 16, 0.05);
}

.briefing-orbit {
  border: 1px solid color-mix(in srgb, var(--color-sand-500) 24%, transparent);
}

.dark .briefing-hero-surface {
  box-shadow: none;
}

.dark .briefing-orbit {
  border-color: color-mix(in srgb, var(--color-sand-500) 20%, transparent);
}
</style>

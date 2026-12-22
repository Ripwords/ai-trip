<script setup lang="ts">
import type { ReviewFinding } from "~/types/review"

const props = defineProps<{
  findings: ReviewFinding[]
  checked: boolean
  checking: boolean
  checkFailed: boolean
  hasStops: boolean
  days: { id: string; date: string }[]
  /** What the paid look added, or null when it hasn't been asked for. */
  deeper: ReviewFinding[] | null
  deeperIsOld: boolean
  deeperLoading: boolean
  deeperError: string
  canEdit: boolean
}>()

const emit = defineEmits<{
  fix: [finding: ReviewFinding]
  check: []
  askDeeper: []
}>()

const grouped = computed(() => groupFindings(props.findings))
const deeperDays = computed(() => groupFindings(props.deeper ?? []).days)

function heading(dayId: string, dayNumber: number): string {
  const date = props.days.find((d) => d.id === dayId)?.date
  return date ? `Day ${dayNumber} · ${dayLabel(date)}` : `Day ${dayNumber}`
}
</script>

<template>
  <div class="space-y-6">
    <section class="rounded-2xl border border-sand-200 bg-white p-5 sm:p-6">
      <h2 class="text-base font-semibold text-sand-900">Review</h2>
      <p class="mt-1 text-sm text-sand-600">
        Times, travel, opening hours and meals. Checked again whenever your plan changes.
      </p>

      <div
        v-if="checkFailed"
        role="alert"
        class="mt-4 flex flex-wrap items-center gap-x-3 rounded-xl bg-red-50 px-4 py-1 text-sm text-red-700"
      >
        <p class="min-w-0 flex-1 basis-48 py-2">
          {{
            checked
              ? "Couldn't check your latest changes. This is from before."
              : "Couldn't check your trip."
          }}
        </p>
        <button
          type="button"
          :disabled="checking"
          class="min-h-11 rounded-lg px-2 font-medium underline-offset-4 hover:underline disabled:opacity-60 focus-ring"
          @click="emit('check')"
        >
          {{ checking ? "Checking" : "Try again" }}
        </button>
      </div>

      <div v-if="!checked && !checkFailed" class="mt-5 space-y-2" aria-busy="true">
        <span class="sr-only">Checking your trip</span>
        <div class="h-20 animate-pulse rounded-xl bg-sand-100" />
        <div class="h-20 animate-pulse rounded-xl bg-sand-100" />
      </div>

      <template v-else-if="checked">
        <p v-if="!hasStops && findings.length === 0" class="mt-5 text-sm text-sand-700">
          Nothing to check yet. Add a few places and any problems will show here.
        </p>
        <p
          v-else-if="findings.length === 0"
          class="mt-5 flex items-center gap-2 rounded-xl bg-forest-50 px-4 py-3 text-sm font-medium text-forest-700"
        >
          <Icon name="lucide:check-circle-2" class="h-5 w-5 shrink-0" />
          No problems found
        </p>

        <div v-if="grouped.trip.length > 0" class="mt-5">
          <h3 class="text-sm font-semibold text-sand-600">Whole trip</h3>
          <ul class="divide-y divide-sand-100">
            <ReviewFindingRow
              v-for="item in grouped.trip"
              :key="item.finding.code"
              :finding="{
                ...item.finding,
                title: item.title,
                message: item.text,
                recommendation: item.days,
              }"
              :can-edit="canEdit"
              @fix="emit('fix', item.finding)"
            />
          </ul>
        </div>

        <div v-for="day in grouped.days" :key="day.dayId" class="mt-5">
          <h3 class="text-sm font-semibold text-sand-600">
            {{ heading(day.dayId, day.dayNumber) }}
          </h3>
          <ul class="divide-y divide-sand-100">
            <ReviewFindingRow
              v-for="finding in day.findings"
              :key="finding.id"
              :finding="finding"
              :can-edit="canEdit"
              @fix="emit('fix', $event)"
            />
          </ul>
        </div>
      </template>
    </section>

    <section v-if="hasStops" class="rounded-2xl border border-sand-200 bg-white p-5 sm:p-6">
      <h2 class="text-base font-semibold text-sand-900">A second opinion</h2>
      <p class="mt-1 text-sm text-sand-600">
        AI reads the whole plan for pace, routes and how well it fits your interests. It only
        comments, and changes nothing.
      </p>

      <div v-if="deeper" class="mt-4" :aria-busy="deeperLoading">
        <p v-if="deeperIsOld" class="text-sm text-amber-700">
          Your plan has changed since this was written.
        </p>
        <p v-if="deeper.length === 0" class="text-sm text-sand-700">Nothing more to add.</p>
        <div v-for="day in deeperDays" :key="day.dayId" class="mt-4">
          <h3 class="text-sm font-semibold text-sand-600">
            {{ heading(day.dayId, day.dayNumber) }}
          </h3>
          <ul class="divide-y divide-sand-100">
            <ReviewFindingRow
              v-for="finding in day.findings"
              :key="finding.id"
              :finding="finding"
              :can-edit="canEdit"
              @fix="emit('fix', $event)"
            />
          </ul>
        </div>
      </div>

      <p v-if="deeperError" role="alert" class="mt-3 text-sm text-red-700">{{ deeperError }}</p>
      <div v-if="!deeper || deeperIsOld" class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          :disabled="deeperLoading"
          class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-sand-300 px-4 text-sm font-medium text-sand-700 transition hover:bg-sand-50 disabled:opacity-60 focus-ring"
          @click="emit('askDeeper')"
        >
          <Icon
            name="lucide:sparkles"
            class="h-4 w-4"
            :class="{ 'animate-pulse': deeperLoading }"
          />
          {{ deeperLoading ? "Reading your plan" : "Ask AI to look deeper" }}
        </button>
        <span class="text-sm text-sand-600">Uses 1 AI credit</span>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { buildPassportRenewals } from "../utils/passport-renewal"
import type { PassportRenewalTone, RenewalPassport } from "../utils/passport-renewal"

const props = defineProps<{
  passports: RenewalPassport[] | null | undefined
  failed?: boolean
}>()

const emit = defineEmits<{ retry: [] }>()

const renewals = computed(() => buildPassportRenewals(props.passports))

const TONE_CLASS: Record<PassportRenewalTone, string> = {
  good: "bg-sand-100 text-sand-700",
  info: "bg-ocean-50 text-ocean-700",
  warn: "bg-amber-50 text-amber-700",
  danger: "bg-red-50 text-red-700",
}
</script>

<template>
  <section class="rounded-2xl border border-sand-200 bg-white p-5">
    <div class="mb-3 flex min-h-11 items-center justify-between gap-3">
      <h2 class="font-display text-lg text-sand-900">Passports</h2>
      <AppButton v-if="renewals.length" look="quiet" to="/settings">Manage passports</AppButton>
    </div>

    <div v-if="failed && !passports" role="alert" class="flex flex-col items-start gap-3">
      <p class="text-sm text-sand-700">Couldn't load your passports.</p>
      <AppButton @click="emit('retry')">Try again</AppButton>
    </div>

    <div v-else-if="!passports" class="h-16 animate-pulse rounded-xl bg-sand-100" />

    <div v-else-if="!renewals.length" class="flex flex-col items-start gap-3">
      <p class="text-sm text-sand-600">
        Add your passport to see visa rules and get a reminder before it runs out.
      </p>
      <AppButton to="/settings">Add a passport</AppButton>
    </div>

    <ul v-else class="divide-y divide-sand-100">
      <li
        v-for="renewal in renewals"
        :key="renewal.countryCode"
        class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 py-3 md:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
      >
        <PassportCover :country-code="renewal.countryCode" :width="44" />

        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <p class="font-medium text-sand-900">{{ renewal.countryName }}</p>
            <span
              v-if="renewal.isDefault"
              class="rounded-full bg-sand-100 px-2 py-0.5 text-sm font-medium text-sand-700"
            >
              Default
            </span>
          </div>
          <p class="mt-0.5 text-sm text-sand-600">{{ renewal.detail }}</p>
        </div>

        <dl
          v-if="renewal.expiryDate"
          class="col-start-2 flex items-center gap-5 tabular-nums md:col-start-3"
        >
          <div>
            <dt class="text-sm text-sand-600">Expires</dt>
            <dd class="mt-0.5 text-sm text-sand-800">
              <NuxtTime
                :datetime="renewal.expiryDate + 'T00:00:00Z'"
                time-zone="UTC"
                locale="en-US"
                month="short"
                day="numeric"
                year="numeric"
              />
            </dd>
          </div>
          <div>
            <dt class="text-sm text-sand-600">Renew by</dt>
            <dd class="mt-0.5 text-sm text-sand-800">
              <NuxtTime
                v-if="renewal.recommendedRenewalDate"
                :datetime="renewal.recommendedRenewalDate + 'T00:00:00Z'"
                time-zone="UTC"
                locale="en-US"
                month="short"
                day="numeric"
                year="numeric"
              />
            </dd>
          </div>
        </dl>

        <span
          class="col-start-2 justify-self-start rounded-full px-2.5 py-0.5 text-sm font-medium md:col-start-4"
          :class="TONE_CLASS[renewal.tone]"
        >
          {{ renewal.headline }}
        </span>
      </li>
    </ul>
  </section>
</template>

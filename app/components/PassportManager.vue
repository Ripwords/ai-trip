<script setup lang="ts">
import { countryByAlpha2, countryFlag } from "#shared/utils/countries"
import { buildPassportRenewal } from "../utils/passport-renewal"

interface Passport {
  id: string
  countryCode: string
  label: string | null
  passportNumber: string | null
  expiryDate: string | null
  isDefault: boolean
}

const { data: passports, error, refresh } = await useFetch<Passport[]>("/api/user/passports")
const toast = useToast()
const { confirm } = useConfirm()

useKeepLastLoaded(passports, error, () =>
  toast.error("Couldn't refresh your passports. Showing the last loaded list."),
)

/** The passport whose form is open, "new" while adding one, or null. */
const openForm = ref<string | null>(null)
const root = ref<HTMLElement | null>(null)
const visibleNumbers = ref<Set<string>>(new Set())
const changingDefault = ref<string | null>(null)

function countryName(code: string): string {
  return countryByAlpha2.get(code)?.name ?? code
}

function maskPassportNumber(num: string): string {
  if (num.length <= 4) return "••••"
  return "•".repeat(num.length - 4) + num.slice(-4)
}

/** How the expiry reads when it needs attention; null while there is time. */
function expiryWarning(passport: Passport): string | null {
  const { tone, headline } = buildPassportRenewal(passport)
  return passport.expiryDate && (tone === "warn" || tone === "danger") ? headline : null
}

function toggleVisibility(id: string) {
  if (!visibleNumbers.value.delete(id)) visibleNumbers.value.add(id)
}

async function closeForm() {
  const opener = openForm.value
  openForm.value = null
  await nextTick()
  root.value?.querySelector<HTMLElement>(`[data-opens="${opener}"]`)?.focus()
}

async function onSaved() {
  await refresh()
  await closeForm()
  toast.success("Passport saved")
}

async function setDefault(passport: Passport) {
  if (changingDefault.value) return
  const name = countryName(passport.countryCode)
  changingDefault.value = passport.id
  try {
    await $fetch(`/api/user/passports/${passport.id}`, {
      method: "PATCH",
      body: { isDefault: true },
    })
    await refresh()
    toast.success(`Visa rules now use your ${name} passport`)
  } catch (e: unknown) {
    console.error("Failed to change the default passport:", e)
    toast.error(`Couldn't make your ${name} passport the default. Please try again.`)
  } finally {
    changingDefault.value = null
  }
}

async function removePassport(passport: Passport) {
  const name = countryName(passport.countryCode)
  const ok = await confirm({
    title: `Remove your ${name} passport?`,
    message: "Its number, expiry date and renewal reminders will be deleted.",
    confirmText: "Remove passport",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/user/passports/${passport.id}`, { method: "DELETE" })
  } catch (e: unknown) {
    console.error("Failed to remove passport:", e)
    toast.error(`Couldn't remove your ${name} passport. Please try again.`)
    return
  }
  await refresh()
  toast.success(`${name} passport removed`)
}
</script>

<template>
  <div ref="root">
    <div
      v-if="!passports"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 text-sm text-sand-700"
    >
      <p class="min-w-0">Couldn't load your passports.</p>
      <AppButton @click="refresh()">Try again</AppButton>
    </div>

    <template v-else>
      <ul v-if="passports.length" class="divide-y divide-sand-200 border-y border-sand-200">
        <li v-for="passport in passports" :key="passport.id" class="py-4">
          <template v-if="openForm === passport.id">
            <p class="mb-3 font-medium text-sand-900">
              {{ countryFlag(passport.countryCode) }} {{ countryName(passport.countryCode) }}
            </p>
            <PassportForm :passport="passport" @saved="onSaved" @cancel="closeForm" />
          </template>

          <template v-else>
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-medium text-sand-900">
                {{ countryFlag(passport.countryCode) }} {{ countryName(passport.countryCode) }}
              </span>
              <span
                v-if="passport.isDefault && passports.length > 1"
                class="rounded-full bg-sand-100 px-2.5 py-0.5 text-sm font-medium text-sand-700"
              >
                Default
              </span>
            </div>
            <p class="mt-1 text-sm text-sand-600">
              <template v-if="passport.expiryDate">
                Expires
                <NuxtTime
                  :datetime="passport.expiryDate + 'T00:00:00Z'"
                  time-zone="UTC"
                  locale="en-US"
                  month="short"
                  day="numeric"
                  year="numeric"
                />
                <span v-if="expiryWarning(passport)" class="font-medium text-red-700">
                  · {{ expiryWarning(passport) }}
                </span>
              </template>
              <template v-else>Add its expiry date to get a reminder before it runs out.</template>
            </p>
            <div
              v-if="passport.passportNumber"
              class="flex items-center gap-1 text-sm text-sand-600"
            >
              <span>
                Number
                <span class="font-mono">
                  {{
                    visibleNumbers.has(passport.id)
                      ? passport.passportNumber
                      : maskPassportNumber(passport.passportNumber)
                  }}
                </span>
              </span>
              <AppButton
                look="quiet"
                :icon="visibleNumbers.has(passport.id) ? 'lucide:eye-off' : 'lucide:eye'"
                :label="
                  visibleNumbers.has(passport.id) ? 'Hide passport number' : 'Show passport number'
                "
                @click="toggleVisibility(passport.id)"
              />
            </div>
            <div v-if="openForm === null" class="-ml-4 mt-1 flex flex-wrap">
              <AppButton
                look="quiet"
                :data-opens="passport.id"
                :aria-label="`Edit ${countryName(passport.countryCode)} passport`"
                @click="openForm = passport.id"
              >
                Edit
              </AppButton>
              <AppButton
                v-if="!passport.isDefault"
                look="quiet"
                :aria-label="`Make default: ${countryName(passport.countryCode)} passport`"
                :loading="changingDefault === passport.id"
                @click="setDefault(passport)"
              >
                Make default
              </AppButton>
              <AppButton
                look="quiet-danger"
                :aria-label="`Remove ${countryName(passport.countryCode)} passport`"
                @click="removePassport(passport)"
              >
                Remove
              </AppButton>
            </div>
          </template>
        </li>
      </ul>

      <div v-if="openForm === null" :class="{ 'mt-4': passports.length }">
        <AppButton
          icon="lucide:plus"
          :look="passports.length ? 'secondary' : 'primary'"
          data-opens="new"
          @click="openForm = 'new'"
        >
          Add passport
        </AppButton>
      </div>
      <div v-else-if="openForm === 'new'" :class="{ 'mt-4': passports.length }">
        <p class="mb-3 font-medium text-sand-900">Add passport</p>
        <PassportForm :passport="null" @saved="onSaved" @cancel="closeForm" />
      </div>
    </template>
  </div>
</template>

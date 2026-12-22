<script setup lang="ts">
const props = defineProps<{
  /** The passport being changed, or null to add one. */
  passport: { id: string; passportNumber: string | null; expiryDate: string | null } | null
}>()

const emit = defineEmits<{ saved: []; cancel: [] }>()

const countryId = useId()
const errorId = useId()
const numberId = useId()
const expiryId = useId()

const countryCode = ref<string | null>(null)
const passportNumber = ref(props.passport?.passportNumber ?? "")
const expiryDate = ref(props.passport?.expiryDate ?? "")
const saving = ref(false)
const problem = ref<string | null>(null)
const missingCountry = ref(false)

const root = ref<HTMLFormElement | null>(null)
onMounted(() => root.value?.querySelector<HTMLElement>("input, button")?.focus())

watch(countryCode, () => {
  missingCountry.value = false
})

async function save() {
  if (saving.value) return
  if (!props.passport && !countryCode.value) {
    missingCountry.value = true
    return
  }
  saving.value = true
  problem.value = null
  const details = {
    passportNumber: passportNumber.value.trim().toUpperCase() || null,
    expiryDate: expiryDate.value || null,
  }
  try {
    if (props.passport) {
      await $fetch(`/api/user/passports/${props.passport.id}`, { method: "PATCH", body: details })
    } else {
      await $fetch("/api/user/passports", {
        method: "POST",
        body: { countryCode: countryCode.value, ...details },
      })
    }
    emit("saved")
  } catch (e: unknown) {
    console.error("Failed to save passport:", e)
    problem.value = humanMessage(
      (e as { data?: { message?: string } }).data?.message,
      "Couldn't save your passport. Please try again.",
    )
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form ref="root" class="space-y-3" novalidate @submit.prevent="save">
    <div v-if="!passport">
      <label :for="countryId" class="mb-1 block text-sm font-medium text-sand-700">Country</label>
      <CountryCombobox
        :id="countryId"
        v-model="countryCode"
        :error-id="missingCountry ? errorId : undefined"
        placeholder="Pick a country"
      />
      <p v-if="missingCountry" :id="errorId" role="alert" class="mt-1.5 text-sm text-red-700">
        Pick the country that issued it.
      </p>
    </div>
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div class="min-w-0">
        <label :for="numberId" class="mb-1 block text-sm font-medium text-sand-700">
          Passport number (optional)
        </label>
        <input
          :id="numberId"
          v-model="passportNumber"
          type="text"
          maxlength="20"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          class="min-h-11 w-full rounded-xl border border-sand-200 bg-sand-50 px-3 text-base uppercase text-sand-900 focus-ring sm:text-sm"
        />
      </div>
      <div class="min-w-0">
        <label :for="expiryId" class="mb-1 block text-sm font-medium text-sand-700">
          Expiry date (optional)
        </label>
        <input
          :id="expiryId"
          v-model="expiryDate"
          type="date"
          class="min-h-11 w-full rounded-xl border border-sand-200 bg-sand-50 px-3 text-base text-sand-900 focus-ring sm:text-sm"
        />
      </div>
    </div>
    <p v-if="problem" role="alert" class="text-sm text-red-700">{{ problem }}</p>
    <div class="flex flex-wrap justify-end gap-2">
      <AppButton look="quiet" :disabled="saving" @click="emit('cancel')">Cancel</AppButton>
      <AppButton type="submit" look="primary" :loading="saving" loading-text="Saving…">
        Save passport
      </AppButton>
    </div>
  </form>
</template>

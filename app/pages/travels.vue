<script setup lang="ts">
import type { CountryInfo } from "#shared/utils/countries"
import type { CountryVisit } from "../utils/country-list"
import type { LoadedRules, VisaAnswer, VisaRule } from "../utils/visa-answer"

definePageMeta({ layout: "app", keepalive: true })
useSeoMeta({
  title: "Travels",
  description: "The countries you've been to, the ones you want to see, and your travel history.",
})

const toast = useToast()
const route = useRoute()

const view = computed(() => (route.query.view === "history" ? "history" : "map"))
const VIEWS = [
  { id: "map", label: "Map", to: { path: "/travels" } },
  { id: "history", label: "History", to: { path: "/travels", query: { view: "history" } } },
] as const

const {
  data: visitedList,
  error: visitedError,
  status: visitedStatus,
  refresh: refreshVisited,
} = useLazyFetch("/api/visited-countries")
useKeepLastLoaded(visitedList, visitedError, () =>
  toast.error("Couldn't refresh your countries. Showing the last ones loaded."),
)

const {
  data: passports,
  error: passportsError,
  refresh: refreshPassports,
} = useLazyFetch("/api/user/passports/summary")

const visits = computed(
  () => new Map((visitedList.value ?? []).map((row) => [row.countryCode, row.visitType])),
)

// Visa rules follow the default passport. Seeding it from the saved ones is not
// a choice the person made, so only later changes are saved.
const { nationality, save: saveNationality, fetch: fetchNationality } = useNationality()
const nationalitySettled = ref(false)
watch(nationality, async (value) => {
  if (!nationalitySettled.value || (await saveNationality(value))) return
  toast.error("Couldn't save your nationality. Please try again.")
})

const defaultPassport = () => passports.value?.find((p) => p.isDefault) ?? passports.value?.[0]

async function settleNationality() {
  nationalitySettled.value = false
  const saved = defaultPassport()
  try {
    if (saved) nationality.value = saved.countryCode
    else if (!nationality.value) await fetchNationality()
  } catch (e: unknown) {
    console.error("Failed to load nationality:", e)
  } finally {
    await nextTick()
    nationalitySettled.value = true
  }
}
onMounted(() => {
  const stop = watch(
    () => passports.value !== undefined || passportsError.value !== undefined,
    (ready) => {
      if (!ready) return
      nextTick(() => stop())
      settleNationality()
    },
    { immediate: true },
  )
})

async function retryPassports() {
  await refreshPassports()
  await settleNationality()
}

const {
  data: loadedVisas,
  error: visasError,
  refresh: refreshVisas,
} = useLazyAsyncData(
  "travels-visa-rules",
  async (): Promise<LoadedRules> => {
    const passport = nationality.value
    if (!passport) return { passport, rules: {} }
    const rules = await $fetch<Record<string, VisaRule>>("/api/visa/check-all", {
      query: { passport },
    })
    return { passport, rules }
  },
  { watch: [nationality] },
)
const visas = computed(() => rulesFor(loadedVisas.value, nationality.value))

// A cookie, so the server draws the same map the person last used.
const mapMode = useCookie<"2d" | "3d">("explore-view-mode", {
  default: () => "2d",
  maxAge: 60 * 60 * 24 * 365,
})
function toggleMap() {
  mapMode.value = mapMode.value === "2d" ? "3d" : "2d"
}

const selected = ref<CountryInfo | null>(null)
const saving = ref(false)
watch(view, () => (selected.value = null))
useFreshOnReturn(async () => {
  void refreshVisited()
  const before = defaultPassport()?.countryCode
  await refreshPassports()
  if (!passportsError.value && defaultPassport()?.countryCode !== before) await settleNationality()
})
onDeactivated(() => (selected.value = null))

async function setVisitType(country: CountryInfo, type: CountryVisit | null) {
  saving.value = true
  try {
    if (type === null) {
      await $fetch(`/api/visited-countries/${country.alpha2}`, { method: "DELETE" })
    } else {
      await $fetch("/api/visited-countries", {
        method: "POST",
        body: { countryCode: country.alpha2, countryName: country.name, visitType: type },
      })
    }
    const others = (visitedList.value ?? []).filter((row) => row.countryCode !== country.alpha2)
    visitedList.value =
      type === null
        ? others
        : [...others, { countryCode: country.alpha2, countryName: country.name, visitType: type }]
    await refreshVisited()
  } catch (e: unknown) {
    console.error("Failed to save the country:", e)
    toast.error(`Couldn't save ${country.name}. Please try again.`)
  } finally {
    saving.value = false
  }
}

const visaDestination = ref<CountryInfo | null>(null)

const visaAnswerFor = (country: CountryInfo) =>
  visaAnswer({
    passport: nationality.value,
    destination: country.alpha2,
    status: visas.value[country.alpha2],
  })

const visaForSelected = computed<VisaAnswer | "loading" | "failed">(() => {
  if (!selected.value || !nationalitySettled.value) return "loading"
  if (nationality.value ? visasError.value : passportsError.value) return "failed"
  if (loadedVisas.value?.passport !== nationality.value) return "loading"
  return visaAnswerFor(selected.value)
})

const retryVisa = () => (nationality.value ? refreshVisas() : retryPassports())
</script>

<template>
  <div>
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="font-display text-2xl text-sand-900 sm:text-3xl">Travels</h1>
      <nav aria-label="Travels" class="flex rounded-full border border-sand-200 bg-white p-1">
        <NuxtLink
          v-for="tab in VIEWS"
          :key="tab.id"
          :to="tab.to"
          :aria-current="view === tab.id ? 'page' : undefined"
          class="focus-ring inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold transition"
          :class="
            view === tab.id ? 'bg-terra-50 text-terra-700' : 'text-sand-700 hover:bg-sand-100'
          "
        >
          {{ tab.label }}
        </NuxtLink>
      </nav>
    </header>

    <TravelHistory
      v-if="view === 'history'"
      class="mt-6"
      :visited="visitedList"
      :visited-failed="!!visitedError"
      :passports="passports"
      :passports-failed="!!passportsError"
      @retry-visited="refreshVisited()"
      @retry-passports="retryPassports"
    />

    <div
      v-else-if="visitedError && !visitedList"
      role="alert"
      class="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-5"
    >
      <p class="min-w-0 text-sm text-sand-700">Couldn't load your countries.</p>
      <AppButton look="primary" :loading="visitedStatus === 'pending'" @click="refreshVisited()">
        Try again
      </AppButton>
    </div>

    <template v-else>
      <div class="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p class="text-sm text-sand-600">
          Pick a country to mark it or see its visa rules. The list and the map do the same things.
        </p>
        <div v-if="nationality" class="flex w-full items-center gap-3 sm:w-auto">
          <label for="travels-nationality" class="shrink-0 text-sm font-medium text-sand-700">
            Visa rules for
          </label>
          <CountryCombobox
            id="travels-nationality"
            v-model="nationality"
            class="min-w-0 flex-1 sm:w-56"
          />
        </div>
        <div
          v-else-if="nationalitySettled"
          class="flex w-full flex-wrap items-center gap-x-3 gap-y-1 sm:w-auto"
        >
          <template v-if="passportsError">
            <p class="text-sm text-sand-700">Couldn't load your passport.</p>
            <AppButton @click="retryPassports">Try again</AppButton>
          </template>
          <template v-else>
            <p class="text-sm text-sand-700">Add your passport to see visa rules.</p>
            <AppButton to="/settings">Add a passport</AppButton>
          </template>
        </div>
      </div>

      <div
        v-if="nationality && visasError"
        role="alert"
        class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-4"
      >
        <p class="min-w-0 text-sm text-sand-700">Couldn't load the visa rules.</p>
        <AppButton @click="refreshVisas()">Try again</AppButton>
      </div>

      <div class="relative mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div class="min-w-0">
          <ClientOnly v-if="mapMode === '2d'">
            <Suspense>
              <LazyScratchMap
                :visit-map="visits"
                :visa-status-map="visas"
                @country-click="selected = $event"
                @toggle-view="toggleMap"
              />
              <template #fallback>
                <SkeletonMap mode="2d" />
              </template>
            </Suspense>
            <template #fallback>
              <SkeletonMap mode="2d" />
            </template>
          </ClientOnly>
          <ClientOnly v-else>
            <LazyGlobeScratchMap
              :visit-map="visits"
              :visa-status-map="visas"
              @country-click="selected = $event"
              @toggle-view="toggleMap"
            />
            <template #fallback>
              <SkeletonMap mode="3d" />
            </template>
          </ClientOnly>
        </div>

        <div class="lg:relative lg:min-h-[30rem]">
          <CountryList
            class="max-h-[28rem] lg:absolute lg:inset-0 lg:max-h-none"
            :visits="visits"
            :visas="visas"
            :loading="!visitedList"
            @select="selected = $event"
          />
        </div>

        <LazyCountryDetailPanel
          :country="selected"
          :visit-type="selected ? visits.get(selected.alpha2) : undefined"
          :visa="visaForSelected"
          :saving="saving"
          @close="selected = null"
          @set-visit-type="setVisitType"
          @check-visa="visaDestination = $event"
          @retry-visa="retryVisa"
        />
      </div>
    </template>

    <LazyVisaChecker
      v-if="visaDestination && nationality"
      :passport="nationality"
      :destination="visaDestination"
      :answer="visaAnswerFor(visaDestination)"
      @close="visaDestination = null"
    />
  </div>
</template>

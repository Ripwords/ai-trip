<script setup lang="ts">
import { authClient } from "../../lib/auth-client"
import { copyText } from "../../utils/copy-text"
import { humanMessage } from "../../utils/human-message"
import { MAX_DISPLAY_NAME, recapHeadline, type RecapOverview } from "#shared/utils/recap"

// One page instance across /recap/<year> changes: the overview is loaded once
// and switching years only swaps which recap is shown.
definePageMeta({ layout: "app", key: "recap" })

const route = useRoute()
const year = computed(() => Number(route.params.year))
useSeoMeta({ title: () => `Your ${year.value} in travel` })

const { data, refresh } = await useFetch<RecapOverview>("/api/recap", { key: "recap-overview" })
const { data: session } = await authClient.useSession(useFetch)
const { confirm } = useConfirm()
const toast = useToast()

const recap = computed(() => data.value?.recaps[year.value] ?? null)
const currentShare = computed(() => data.value?.shares[year.value] ?? null)

const firstName = computed(() => session.value?.user?.name?.split(/\s+/)[0] ?? "")
// A live share's name wins, even when it was left blank on purpose.
const nameFor = () =>
  currentShare.value ? (currentShare.value.displayName ?? "") : firstName.value
const name = ref(nameFor())
watch([year, currentShare], () => {
  name.value = nameFor()
  copied.value = false
})

const busy = ref(false)
const stopping = ref(false)
const copied = ref(false)
const displayName = computed(() => name.value.trim() || null)
const headline = computed(() => (recap.value ? recapHeadline(recap.value, displayName.value) : ""))
const imageUrl = computed(() => {
  const query = displayName.value ? `?name=${encodeURIComponent(displayName.value)}` : ""
  return `/api/recap/${year.value}/story.png${query}`
})

async function share() {
  busy.value = true
  copied.value = false
  const updating = !!currentShare.value
  try {
    const { url } = await $fetch(`/api/recap/${year.value}/share`, {
      method: "POST",
      body: { displayName: displayName.value },
    })
    if (updating) toast.success("Shared recap updated.")
    else {
      const link = { title: `My ${year.value} in travel`, url }
      const sent = await sendLink(link, { share: deviceShare(), copy: copyText })
      if (sent === "copied") toast.success("Link copied.")
      else if (sent !== "shared") toast.info("Your link is ready. Copy it from the box below.")
    }
    await refresh()
  } catch (e: unknown) {
    const err = e as { data?: { message?: string } }
    toast.error(humanMessage(err.data?.message, "Couldn't share your recap. Please try again."))
  } finally {
    busy.value = false
  }
}

async function stopSharing() {
  const ok = await confirm({
    title: `Stop sharing your ${year.value} recap?`,
    message:
      "The link stops working for everyone who has it. Sharing again later gives you a new link.",
    confirmText: "Stop sharing",
    destructive: true,
  })
  if (!ok) return
  stopping.value = true
  try {
    await $fetch(`/api/recap/${year.value}/share`, { method: "DELETE" })
    await refresh()
  } catch (e: unknown) {
    console.error("Failed to stop sharing recap:", e)
    toast.error("Couldn't stop sharing. Please try again.")
  } finally {
    stopping.value = false
  }
}

async function copyLink() {
  if (!currentShare.value) return
  copied.value = await copyText(currentShare.value.url)
  if (copied.value) toast.success("Link copied.")
  else toast.error("Couldn't copy the link. Select it and copy it by hand.")
}
</script>

<template>
  <div class="mx-auto max-w-2xl space-y-6">
    <div v-if="!recap" class="rounded-2xl border border-sand-200 bg-white p-6">
      <h1 class="font-display text-2xl text-sand-900">No recap for {{ year }}</h1>
      <p class="mt-2 text-sm text-sand-600">
        A recap appears once a year has a trip or a flight in it.
      </p>
      <AppButton to="/travels?view=history" class="mt-4">Back to Travels</AppButton>
    </div>

    <template v-else>
      <nav v-if="(data?.years.length ?? 0) > 1" class="flex flex-wrap gap-2" aria-label="Years">
        <NuxtLink
          v-for="y in data?.years"
          :key="y"
          :to="`/recap/${y}`"
          replace
          :aria-current="y === year ? 'page' : undefined"
          class="inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold focus-ring"
          :class="
            y === year
              ? 'border-terra-400 bg-terra-50 text-terra-700'
              : 'border-sand-200 bg-white text-sand-700 hover:border-sand-300'
          "
        >
          {{ y }}
        </NuxtLink>
      </nav>

      <RecapCard :recap="recap" :headline="headline" />

      <section class="rounded-2xl border border-sand-200 bg-white p-6">
        <h2 class="text-base font-semibold text-sand-900">Share your year</h2>
        <p class="mt-1 text-sm text-sand-600">
          Shared recaps show totals and flags only: no dates, airports or trip names.
        </p>

        <label class="mt-4 block text-sm font-medium text-sand-700" for="recap-name">
          Name on the card
        </label>
        <input
          id="recap-name"
          v-model="name"
          :maxlength="MAX_DISPLAY_NAME"
          :placeholder="`Leave blank to show “My ${year}”`"
          class="mt-1 min-h-11 w-full rounded-lg border border-sand-200 bg-white px-3 text-sm text-sand-900 input-focus"
        />

        <div v-if="currentShare" class="mt-4 space-y-3">
          <div class="flex gap-2">
            <input
              :value="currentShare.url"
              readonly
              aria-label="Recap link"
              class="min-h-11 min-w-0 flex-1 rounded-lg border border-sand-200 bg-white px-3 text-sm text-sand-700 input-focus"
              @focus="($event.target as HTMLInputElement).select()"
            />
            <AppButton
              look="primary"
              :icon="copied ? 'lucide:check' : 'lucide:copy'"
              class="shrink-0"
              @click="copyLink"
            >
              {{ copied ? "Copied" : "Copy link" }}
            </AppButton>
          </div>
          <p class="text-sm text-sand-600">
            The link shows your recap as it was when you shared it. Update it to include newer
            travel or a new name.
          </p>
        </div>

        <div class="mt-4 flex flex-wrap gap-2">
          <AppButton
            :look="currentShare ? 'secondary' : 'primary'"
            :icon="currentShare ? 'lucide:refresh-cw' : 'lucide:share-2'"
            :loading="busy"
            :loading-text="currentShare ? 'Updating…' : 'Creating link…'"
            @click="share"
          >
            {{ currentShare ? "Update shared recap" : "Share link" }}
          </AppButton>
          <AppButton :href="imageUrl" download icon="lucide:download">Save image</AppButton>
          <AppButton
            v-if="currentShare"
            look="quiet-danger"
            :loading="stopping"
            loading-text="Stopping…"
            @click="stopSharing"
          >
            Stop sharing
          </AppButton>
        </div>
      </section>
    </template>
  </div>
</template>

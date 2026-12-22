<script setup lang="ts">
definePageMeta({ layout: "app" })
useSeoMeta({
  title: "Settings",
  description: "Manage your Plantrip account settings and preferences.",
})

import { authClient } from "../lib/auth-client"
const { data: session } = await authClient.useSession(useFetch)
const {
  data: aiUsage,
  error: aiUsageError,
  refresh: refreshAiUsage,
} = useLazyFetch<{
  used: number
  limit: number
  remaining: number
}>("/api/ai/usage")

const { mode, setMode } = useDarkMode()

const modeLabels: Record<string, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
}

const modeIcons: Record<string, string> = {
  light: "lucide:sun",
  dark: "lucide:moon",
  system: "lucide:monitor",
}
</script>

<template>
  <div class="mx-auto max-w-lg space-y-6">
    <h1 class="font-display text-2xl text-sand-900">Settings</h1>

    <!-- Profile -->
    <div class="rounded-2xl border border-sand-200 bg-white p-6">
      <h2 class="text-sm font-semibold text-sand-900">Profile</h2>
      <div v-if="session?.user" class="mt-4 flex items-center gap-4">
        <img
          v-if="session.user.image"
          :src="session.user.image"
          :alt="session.user.name"
          class="h-14 w-14 rounded-full"
        />
        <div
          v-else
          class="flex h-14 w-14 items-center justify-center rounded-full bg-terra-100 text-lg font-bold text-terra-600"
        >
          {{ session.user.name?.charAt(0) ?? "?" }}
        </div>
        <div class="min-w-0">
          <p class="font-medium text-sand-900">{{ session.user.name }}</p>
          <p class="break-words text-sm text-sand-600">{{ session.user.email }}</p>
        </div>
      </div>
    </div>

    <!-- Passports -->
    <div class="rounded-2xl border border-sand-200 bg-white p-6">
      <h2 class="text-sm font-semibold text-sand-900">Passports</h2>
      <p class="mt-1 text-sm text-sand-600">
        Used for visa rules and renewal reminders. Add every passport you travel on.
      </p>
      <div class="mt-4">
        <PassportManager />
      </div>
    </div>

    <InstallApp />

    <NotificationSettings />

    <!-- Calendar feed -->
    <div class="rounded-2xl border border-sand-200 bg-white p-6">
      <h2 class="text-sm font-semibold text-sand-900">Calendar</h2>
      <CalendarFeedSettings />
    </div>

    <!-- AI Usage -->
    <div class="rounded-2xl border border-sand-200 bg-white p-6">
      <h2 class="text-sm font-semibold text-sand-900">AI credits</h2>
      <div
        v-if="aiUsageError && !aiUsage"
        role="alert"
        class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-sand-700"
      >
        <p class="min-w-0">Couldn't load your AI credits.</p>
        <AppButton @click="refreshAiUsage()">Try again</AppButton>
      </div>
      <div v-else-if="!aiUsage" class="mt-4 h-14 animate-pulse rounded-xl bg-sand-100" />
      <div v-else class="mt-4">
        <div class="flex items-baseline justify-between">
          <p class="text-sm text-sand-600">
            <span class="font-semibold text-sand-900">{{ aiUsage.used }}</span> /
            {{ aiUsage.limit }} credits used
          </p>
          <p class="text-sm text-sand-600">Resets monthly</p>
        </div>
        <div
          role="progressbar"
          :aria-valuemin="0"
          :aria-valuemax="aiUsage.limit"
          :aria-valuenow="aiUsage.used"
          :aria-label="`AI credits used: ${aiUsage.used} of ${aiUsage.limit}`"
          class="mt-2 h-2 w-full rounded-full bg-sand-200"
        >
          <div
            class="h-2 rounded-full bg-terra-500 transition-all"
            :style="{ width: `${Math.min((aiUsage.used / aiUsage.limit) * 100, 100)}%` }"
          />
        </div>
        <p class="mt-1 text-sm text-sand-600">{{ aiUsage.remaining }} remaining</p>
      </div>
    </div>

    <!-- Theme -->
    <div class="rounded-2xl border border-sand-200 bg-white p-6">
      <h2 class="text-sm font-semibold text-sand-900">Theme</h2>
      <div role="group" aria-label="Theme" class="mt-4 flex flex-wrap gap-2">
        <button
          v-for="m in ['light', 'dark', 'system']"
          :key="m"
          type="button"
          :aria-pressed="mode === m"
          class="flex min-h-11 items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition focus-ring active:scale-95"
          :class="
            mode === m
              ? 'border-terra-400 bg-terra-50 text-terra-700'
              : 'border-sand-200 text-sand-600 hover:border-sand-300'
          "
          @click="setMode(m as 'light' | 'dark' | 'system')"
        >
          <Icon :name="modeIcons[m] ?? 'lucide:sun'" class="h-4 w-4" />
          {{ modeLabels[m] }}
          <Icon v-if="mode === m" name="lucide:check" class="h-4 w-4 text-terra-600" />
        </button>
      </div>
    </div>
  </div>
</template>

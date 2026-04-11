<script setup lang="ts">
definePageMeta({ layout: "app" })
useSeoMeta({
  title: "Settings",
  description: "Manage your AI Trip account settings and preferences.",
})

import { IonSegment, IonSegmentButton, IonLabel } from "@ionic/vue"
import { authClient } from "../lib/auth-client"
const { data: session } = await authClient.useSession(useFetch)
const { data: aiUsage } = await useFetch<{
  used: number
  limit: number
  remaining: number
}>("/api/ai/usage")

const { mode, setMode } = useDarkMode()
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
        <div>
          <p class="font-medium text-sand-900">{{ session.user.name }}</p>
          <p class="text-sm text-sand-500">{{ session.user.email }}</p>
        </div>
      </div>
    </div>

    <!-- Passports -->
    <div class="rounded-2xl border border-sand-200 bg-white p-6">
      <h2 class="text-sm font-semibold text-sand-900">Passports</h2>
      <p class="mt-1 text-xs text-sand-500">
        Used for visa requirement checks. Add multiple if you hold dual citizenship.
      </p>
      <div class="mt-4">
        <PassportManager />
      </div>
    </div>

    <!-- AI Usage -->
    <div class="rounded-2xl border border-sand-200 bg-white p-6">
      <h2 class="text-sm font-semibold text-sand-900">AI Usage</h2>
      <div v-if="aiUsage" class="mt-4">
        <div class="flex items-baseline justify-between">
          <p class="text-sm text-sand-600">
            <span class="font-semibold text-sand-900">{{ aiUsage.used }}</span> /
            {{ aiUsage.limit }} prompts used
          </p>
          <p class="text-xs text-sand-400">Resets monthly</p>
        </div>
        <div class="mt-2 h-2 w-full rounded-full bg-sand-200">
          <div
            class="h-2 rounded-full bg-terra-500 transition-all"
            :style="{ width: `${Math.min((aiUsage.used / aiUsage.limit) * 100, 100)}%` }"
          />
        </div>
        <p class="mt-1 text-xs text-sand-500">{{ aiUsage.remaining }} remaining</p>
      </div>
    </div>

    <!-- Theme -->
    <div class="rounded-2xl border border-sand-200 bg-white p-6">
      <h2 class="text-sm font-semibold text-sand-900">Theme</h2>
      <div class="mt-4">
        <ClientOnly>
          <ion-segment
            :value="mode"
            mode="ios"
            @ion-change="(e: CustomEvent) => setMode(e.detail.value as 'light' | 'dark' | 'system')"
          >
            <ion-segment-button value="light">
              <Icon name="lucide:sun" class="h-4 w-4" />
              <ion-label>Light</ion-label>
            </ion-segment-button>
            <ion-segment-button value="dark">
              <Icon name="lucide:moon" class="h-4 w-4" />
              <ion-label>Dark</ion-label>
            </ion-segment-button>
            <ion-segment-button value="system">
              <Icon name="lucide:monitor" class="h-4 w-4" />
              <ion-label>System</ion-label>
            </ion-segment-button>
          </ion-segment>
          <template #fallback>
            <div class="flex gap-1.5 overflow-x-auto">
              <div class="flex shrink-0 items-center gap-1.5 rounded-full border border-sand-200 px-3 py-1.5 text-sm text-sand-500">
                <Icon name="lucide:sun" class="h-4 w-4" />
                Light
              </div>
              <div class="flex shrink-0 items-center gap-1.5 rounded-full border border-sand-200 px-3 py-1.5 text-sm text-sand-500">
                <Icon name="lucide:moon" class="h-4 w-4" />
                Dark
              </div>
              <div class="flex shrink-0 items-center gap-1.5 rounded-full border border-sand-200 px-3 py-1.5 text-sm text-sand-500">
                <Icon name="lucide:monitor" class="h-4 w-4" />
                System
              </div>
            </div>
          </template>
        </ClientOnly>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { NuxtError } from "#app"
import { errorPage } from "~/utils/error-page"

const props = defineProps<{ error: NuxtError }>()

// Asked in the browser only: a cached page must never carry one visitor's session.
const signedIn = ref(false)
onMounted(async () => {
  try {
    const session = await $fetch<{ user?: unknown } | null>("/api/auth/get-session")
    signedIn.value = Boolean(session?.user)
  } catch {
    signedIn.value = false
  }
})

const page = computed(() => errorPage(props.error.statusCode, signedIn.value))
const leave = () => clearError({ redirect: page.value.to })

useHead({ title: () => page.value.title })
</script>

<template>
  <main class="flex min-h-dvh flex-col items-center justify-center bg-sand-50 px-6 text-center">
    <img src="/image.png" alt="Plantrip" class="h-14 w-14 rounded-xl" />
    <h1 class="mt-6 font-display text-2xl text-sand-900">{{ page.title }}</h1>
    <p class="mt-2 max-w-sm text-sand-600">{{ page.text }}</p>
    <AppButton look="primary" class="mt-6" @click="leave">{{ page.button }}</AppButton>
  </main>
</template>

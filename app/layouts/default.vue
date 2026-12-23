<script setup lang="ts">
import { GUIDES } from "#shared/utils/public-site"
import { authClient } from "../lib/auth-client"

// This layout serves `/`, which is cached by a shared ISR edge cache that
// ignores cookies: whatever one request renders is replayed to every visitor.
// The session must therefore never be fetched during SSR here — a logged-in
// visitor triggering a revalidation would have their session (or a transient
// upstream error page) baked into the cached payload for everyone. Client-only.
const clientOnlyUseFetch = ((request: string, opts?: Record<string, unknown>) =>
  useFetch(request, { ...opts, server: false })) as typeof useFetch
const { data: session } = await authClient.useSession(clientOnlyUseFetch)
const isLoggedIn = computed(() => !!session.value?.user)
const { cycle, modeIcon, modeLabel } = useDarkMode()

const { pending: signInPending, failed: signInFailed, start: signInWithGoogle } = useGoogleSignIn()
const toast = useToast()
watch(signInFailed, (failed) => {
  if (failed) toast.error("Couldn't open Google. Check your connection and try again.")
})
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-sand-50">
    <SkipLink />
    <header class="glass sticky top-0 z-50 border-b border-sand-200/50">
      <nav class="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <NuxtLink to="/" class="flex min-h-11 items-center gap-2">
          <NuxtImg src="/image.png" alt="Plantrip" class="h-8 w-8 rounded-lg" loading="eager" />
          <span class="font-display text-lg whitespace-nowrap text-sand-900">Plantrip</span>
        </NuxtLink>
        <div class="flex items-center gap-2 sm:gap-3">
          <ClientOnly>
            <AppButton
              look="quiet"
              :icon="modeIcon"
              :label="`Theme: ${modeLabel}`"
              @click="cycle"
            />
          </ClientOnly>
          <ClientOnly>
            <AppButton v-if="isLoggedIn" look="primary" to="/dashboard">My trips</AppButton>
            <AppButton
              v-else
              look="primary"
              class="whitespace-nowrap"
              :loading="signInPending"
              loading-text="Opening Google…"
              @click="signInWithGoogle"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                  fill="#fff"
                  opacity="0.95"
                />
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#fff"
                  opacity="0.85"
                />
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#fff"
                  opacity="0.75"
                />
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#fff"
                />
              </svg>
              <span class="sm:hidden">Sign in</span>
              <span class="hidden sm:inline">Sign in with Google</span>
            </AppButton>
            <template #fallback>
              <span
                class="inline-flex min-h-11 items-center rounded-full bg-cta/60 px-5 text-sm font-medium text-white shadow-sm"
                aria-hidden="true"
              >
                &nbsp;
              </span>
            </template>
          </ClientOnly>
        </div>
      </nav>
    </header>
    <main id="main" tabindex="-1" class="flex-1 outline-none">
      <slot />
    </main>
    <footer class="border-t border-sand-200/50 py-6 text-center text-sm text-sand-600">
      <div class="mx-auto max-w-7xl px-6">
        <nav aria-label="Guides">
          <ul class="flex flex-wrap justify-center gap-x-6">
            <li v-for="guide in GUIDES" :key="guide.path">
              <NuxtLink
                :to="guide.path"
                class="focus-ring inline-flex min-h-11 items-center rounded underline-offset-4 hover:underline"
              >
                {{ guide.name }}
              </NuxtLink>
            </li>
          </ul>
        </nav>
        <p class="mt-3">
          &copy; {{ new Date().getFullYear() }} Plantrip. AI trip planning with places from Google
          Maps.
        </p>
      </div>
    </footer>
  </div>
</template>

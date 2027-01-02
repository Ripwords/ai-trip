<script setup lang="ts">
import { SAVED_CACHE, SAVED_FOR } from "#shared/utils/saved-copies"
import { authClient } from "../lib/auth-client"

const route = useRoute()
/** Joined one trip with a code: none of the account pages are theirs. */
const asGuest = computed(() => route.meta.asGuest === true)
const signInHere = computed(() => ({
  path: SIGN_IN_ROUTE,
  query: { [RETURN_TO_PARAM]: route.path },
}))
const { data: session, error: sessionError } = await authClient.useSession(useFetch)

// A check that fails must not turn the person into "?".
const lastUser = useState<{ name: string; email: string; image?: string | null } | null>(
  "last-user",
  () => null,
)
watchEffect(() => {
  if (session.value?.user) lastUser.value = session.value.user
})
const user = computed(() => session.value?.user ?? lastUser.value)
const recheckSession = () => authClient.$store.notify("$sessionSignal")

const showUserMenu = ref(false)
const menuRef = ref<HTMLElement | null>(null)
const menuButton = ref<HTMLButtonElement | null>(null)

// Someone else signing in after a session ran out must not find the last person's trips.
onMounted(() =>
  watch(
    () => session.value?.user.id,
    async (id) => {
      if (!id) return
      void requestPersistence(isInstalledApp(), navigator.storage, localStorage)
      const last = localStorage.getItem(SAVED_FOR)
      if (last === id) return
      if (last) await window.caches?.delete(SAVED_CACHE)
      localStorage.setItem(SAVED_FOR, id)
    },
    { immediate: true },
  ),
)

async function logout() {
  // While still signed in, or the server can't tell whose device this was.
  await Promise.allSettled([forgetThisDevice(), window.caches?.delete(SAVED_CACHE)])
  try {
    await authClient.signOut()
  } catch {
    // Sign-out may fail if session already expired — redirect anyway
  }
  // A read may have started while the sign-out request was in flight.
  await window.caches?.delete(SAVED_CACHE).catch(() => {})
  await navigateTo("/?logout=1", { external: true })
}

// Close on click outside
function handleClickOutside(e: MouseEvent) {
  if (menuRef.value && !menuRef.value.contains(e.target as Node)) {
    showUserMenu.value = false
  }
}

// Close on Escape
function handleEscape(e: KeyboardEvent) {
  if (e.key === "Escape" && showUserMenu.value) {
    showUserMenu.value = false
    menuButton.value?.focus()
  }
}

function closeWhenFocusLeaves(e: FocusEvent) {
  if (e.relatedTarget && !menuRef.value?.contains(e.relatedTarget as Node)) {
    showUserMenu.value = false
  }
}

onMounted(() => {
  document.addEventListener("click", handleClickOutside)
  document.addEventListener("keydown", handleEscape)
})
onUnmounted(() => {
  document.removeEventListener("click", handleClickOutside)
  document.removeEventListener("keydown", handleEscape)
})
</script>

<template>
  <div class="min-h-dvh bg-sand-50" :class="{ 'compact-header': route.meta.compactHeader }">
    <SkipLink />
    <OfflineBar />
    <header class="glass sticky top-0 z-50 border-b border-sand-200/50">
      <nav
        class="mx-auto flex max-w-7xl items-center justify-between py-3.5 pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))]"
      >
        <NuxtLink :to="asGuest ? '/' : '/dashboard'" class="flex min-h-11 items-center gap-2">
          <NuxtImg src="/image.png" alt="Plantrip" class="h-8 w-8 rounded-lg" loading="eager" />
          <span class="font-display text-lg text-sand-900">Plantrip</span>
        </NuxtLink>
        <AppButton v-if="asGuest" :to="signInHere">Sign in</AppButton>
        <div v-else class="flex items-center gap-2">
          <NuxtLink
            v-for="tab in NAV_TABS"
            :key="tab.to"
            :to="tab.to"
            class="hidden min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition focus-ring sm:inline-flex"
            :class="
              isTabActive(tab.to, route.path)
                ? 'bg-sand-100 text-sand-900'
                : 'text-sand-600 hover:bg-sand-100 hover:text-sand-800'
            "
            :aria-current="isTabActive(tab.to, route.path) ? 'page' : undefined"
          >
            <Icon :name="tab.icon" class="h-4 w-4" />
            <span>{{ tab.label }}</span>
          </NuxtLink>
          <!-- User pill with dropdown -->
          <div ref="menuRef" class="relative" @focusout="closeWhenFocusLeaves">
            <button
              ref="menuButton"
              type="button"
              class="flex min-h-11 items-center gap-2 rounded-full bg-sand-100 px-3 py-1.5 transition hover:bg-sand-200 focus-ring"
              :aria-expanded="showUserMenu"
              aria-label="Account menu"
              @click.stop="showUserMenu = !showUserMenu"
            >
              <ClientOnly>
                <img
                  v-if="user?.image"
                  :src="user.image"
                  :alt="user.name || ''"
                  class="h-6 w-6 rounded-full object-cover"
                  referrerpolicy="no-referrer"
                />
                <div
                  v-else
                  class="flex h-6 w-6 items-center justify-center rounded-full bg-terra-100 text-sm font-semibold text-terra-700"
                >
                  {{ user?.name?.charAt(0)?.toUpperCase() || "?" }}
                </div>
                <template #fallback>
                  <div class="h-6 w-6 rounded-full bg-sand-200" />
                </template>
              </ClientOnly>
              <span class="hidden text-sm font-medium text-sand-700 sm:inline">
                {{ user?.name }}
              </span>
              <Icon
                name="lucide:chevron-down"
                class="h-3 w-3 text-sand-400 transition-transform"
                :class="{ 'rotate-180': showUserMenu }"
              />
            </button>

            <!-- Dropdown -->
            <Transition
              enter-active-class="duration-150 ease-out"
              enter-from-class="scale-95 opacity-0"
              enter-to-class="scale-100 opacity-100"
              leave-active-class="duration-100 ease-in"
              leave-from-class="scale-100 opacity-100"
              leave-to-class="scale-95 opacity-0"
            >
              <div
                v-if="showUserMenu"
                class="absolute right-0 top-full mt-2 w-56 origin-top-right rounded-xl border border-sand-200 bg-white p-1.5 shadow-lg"
              >
                <!-- User info -->
                <div class="px-3 py-2">
                  <p class="text-sm font-medium text-sand-900">{{ user?.name }}</p>
                  <p class="text-sm text-sand-500">{{ user?.email }}</p>
                </div>

                <div v-if="sessionError" class="px-3 pb-2">
                  <p class="text-sm text-sand-700">Couldn't check your account.</p>
                  <AppButton class="mt-2" @click="recheckSession">Try again</AppButton>
                </div>

                <div class="my-1 border-t border-sand-100" />

                <!-- Menu items -->
                <NuxtLink
                  to="/settings"
                  class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-sand-700 transition hover:bg-sand-50 focus-ring"
                  @click="showUserMenu = false"
                >
                  <Icon name="lucide:settings" class="h-4 w-4 text-sand-400" />
                  Settings
                </NuxtLink>

                <div class="my-1 border-t border-sand-100" />

                <button
                  type="button"
                  class="focus-ring flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-700 transition hover:bg-red-50"
                  @click="logout"
                >
                  <Icon name="lucide:log-out" class="h-4 w-4" />
                  Log out
                </button>
              </div>
            </Transition>
          </div>
        </div>
      </nav>
    </header>
    <main
      id="main"
      tabindex="-1"
      class="app-main outline-none mx-auto max-w-7xl py-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:py-8 sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))]"
    >
      <slot />
    </main>
    <NavMobile v-if="!asGuest" />
  </div>
</template>

<style scoped>
@media (width < 40rem) {
  .compact-header {
    --header-inset: env(safe-area-inset-top, 0px);
    /* Leave the same 7px clearance below the sticky header for jumps and drafting. */
    --app-header-offset: calc(4rem + var(--header-inset));
  }
  .compact-header > header {
    padding-top: var(--header-inset);
  }
  .compact-header > header > nav {
    padding-block: 0.375rem;
    padding-left: max(1rem, env(safe-area-inset-left));
    padding-right: max(1rem, env(safe-area-inset-right));
  }
}

/* On mobile, pad bottom to clear the fixed tab bar + safe area */
@media (max-width: 639px) {
  .app-main {
    padding-bottom: calc(5rem + env(safe-area-inset-bottom, 0px));
  }
}
</style>

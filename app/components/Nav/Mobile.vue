<script setup lang="ts">
const route = useRoute()
const { open: keyboardOpen } = useKeyboardOpen()
const reducedMotion = useReducedMotion()

/** Tapping the tab you are on goes back to the top. */
function onTap(to: string) {
  if (route.path !== to) return
  window.scrollTo({ top: 0, behavior: reducedMotion.value ? "instant" : "smooth" })
}
</script>

<template>
  <nav
    data-bottom-bar
    v-show="!keyboardOpen"
    aria-label="Main"
    class="fixed bottom-0 left-0 z-50 w-full border-t border-sand-200/50 bg-sand-50 sm:hidden"
    style="
      padding-bottom: env(safe-area-inset-bottom);
      padding-left: env(safe-area-inset-left);
      padding-right: env(safe-area-inset-right);
    "
  >
    <ul class="flex h-16 flex-row items-center justify-around">
      <li v-for="tab in NAV_TABS" :key="tab.to">
        <NuxtLink
          :to="tab.to"
          @click="onTap(tab.to)"
          class="focus-ring relative flex min-h-14 min-w-20 flex-col items-center justify-center rounded-xl px-3 py-1 transition-colors"
          :class="
            isTabActive(tab.to, route.path)
              ? 'font-semibold text-terra-700'
              : 'text-sand-600 hover:text-sand-800'
          "
          :aria-current="isTabActive(tab.to, route.path) ? 'page' : undefined"
        >
          <span
            v-if="isTabActive(tab.to, route.path)"
            class="absolute top-0 h-0.5 w-8 rounded-full bg-terra-500"
          />
          <Icon :name="tab.icon" class="mb-0.5 text-xl" />
          <span class="text-sm">{{ tab.label }}</span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>

<script setup lang="ts">
useHead({
  titleTemplate: "%s %separator %siteName",
  templateParams: {
    siteName: "Plantrip",
    separator: "·",
  },
})

// Follows the phone when it switches between light and dark by itself.
useDarkMode()

// iOS shows a pressed state only on pages that listen for touches.
onMounted(() => document.addEventListener("touchstart", () => {}, { passive: true }))

useSeoMeta({
  ogType: "website",
  ogSiteName: "Plantrip",
  twitterCard: "summary_large_image",
})
</script>

<template>
  <VitePwaManifest />
  <NuxtPwaAssets />
  <AppSplashScreen />
  <NuxtRouteAnnouncer />
  <NuxtLoadingIndicator color="var(--color-sand-400)" :height="2" />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <ClientOnly>
    <ConfirmDialog />
  </ClientOnly>
  <ClientOnly>
    <ToastHost />
  </ClientOnly>
</template>

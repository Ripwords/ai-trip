<script setup lang="ts">
import type { NotificationSettings } from "#shared/utils/notifications"

const DISMISSED = "notification-prompt-dismissed"

const { data: settings } = useFetch<NotificationSettings>("/api/user/notifications", {
  server: false,
  lazy: true,
})
const { standing, busy, turnOn } = usePushNotifications(settings)

const dismissed = ref(true)
onMounted(() => (dismissed.value = localStorage.getItem(DISMISSED) !== null))
function dismiss() {
  dismissed.value = true
  localStorage.setItem(DISMISSED, "1")
}

const showing = computed(
  () =>
    !dismissed.value &&
    settings.value?.available === true &&
    (standing.value === "off" || standing.value === "install-first"),
)
</script>

<template>
  <section
    v-if="showing"
    aria-labelledby="notification-prompt"
    class="rounded-2xl border border-sand-200 bg-white p-4"
  >
    <h2 id="notification-prompt" class="text-base font-medium text-sand-900">
      Get reminded before you go
    </h2>
    <p class="mt-1 text-sm text-sand-600">
      Flights, unfinished packing and passport dates, sent to this device.
    </p>
    <div class="mt-3 flex flex-wrap gap-2">
      <AppButton v-if="standing === 'install-first'" to="/settings#notifications">
        See how
      </AppButton>
      <AppButton v-else :loading="busy" loading-text="Turning on…" @click="turnOn">
        Turn on notifications
      </AppButton>
      <AppButton look="quiet" @click="dismiss">Not now</AppButton>
    </div>
  </section>
</template>

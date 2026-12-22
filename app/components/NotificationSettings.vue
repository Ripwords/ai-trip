<script setup lang="ts">
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_KIND_COPY,
  type NotificationKind,
  type NotificationSettings,
} from "#shared/utils/notifications"

const {
  data: settings,
  error,
  refresh,
} = await useFetch<NotificationSettings>("/api/user/notifications")
const toast = useToast()
useKeepLastLoaded(settings, error, () =>
  toast.error("Couldn't refresh your notification settings. Showing the last loaded ones."),
)
const { standing, busy, turnOn, turnOff } = usePushNotifications(settings)

const muted = ref<NotificationKind[]>([])
watchEffect(() => {
  if (settings.value?.available) muted.value = settings.value.muted
})

async function setKind(kind: NotificationKind, on: boolean) {
  const before = muted.value
  muted.value = on ? before.filter((k) => k !== kind) : [...before, kind]
  try {
    await $fetch("/api/user/notifications", { method: "PUT", body: { muted: muted.value } })
  } catch (e: unknown) {
    console.error("Saving notification settings failed:", e)
    muted.value = before
    toast.error("Couldn't save that. Please try again.")
  }
}
</script>

<template>
  <div
    v-if="!settings || settings.available"
    id="notifications"
    class="scroll-mt-20 rounded-2xl border border-sand-200 bg-white p-6"
  >
    <h2 class="text-sm font-semibold text-sand-900">Notifications</h2>

    <div
      v-if="!settings"
      role="alert"
      class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-sand-700"
    >
      <p class="min-w-0">Couldn't load your notification settings.</p>
      <AppButton @click="refresh()">Try again</AppButton>
    </div>

    <template v-else>
      <p class="mt-1 text-sm text-sand-600">
        <template v-if="standing === 'install-first'">
          On iPhone and iPad, notifications work once Plantrip is on your Home Screen.
        </template>
        <template v-else-if="standing === 'unsupported'">
          This browser can't receive notifications. Try Plantrip on your phone.
        </template>
        <template v-else-if="standing === 'blocked'">
          Notifications are blocked for Plantrip. Allow them in this device's settings, then come
          back.
        </template>
        <template v-else
          >Invites and reminders on this device, even when the app is closed.</template
        >
      </p>

      <InstallSteps v-if="standing === 'install-first'" class="mt-4" />

      <AppButton
        v-else-if="standing === 'off'"
        icon="lucide:bell"
        :loading="busy"
        loading-text="Turning on…"
        class="mt-4"
        @click="turnOn"
      >
        Turn on notifications
      </AppButton>

      <template v-else-if="standing === 'on'">
        <ul class="mt-3 divide-y divide-sand-200">
          <li v-for="kind in NOTIFICATION_KINDS" :key="kind">
            <label class="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-2">
              <span class="min-w-0">
                <span class="block text-sm font-medium text-sand-900">{{
                  NOTIFICATION_KIND_COPY[kind].label
                }}</span>
                <span class="block text-sm text-sand-600">{{
                  NOTIFICATION_KIND_COPY[kind].detail
                }}</span>
              </span>
              <AppSwitch
                :model-value="!muted.includes(kind)"
                @update:model-value="setKind(kind, $event)"
              />
            </label>
          </li>
        </ul>
        <div class="border-t border-sand-200 pt-3">
          <AppButton look="quiet" class="-ml-4" :disabled="busy" @click="turnOff">
            Turn off on this device
          </AppButton>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { GUEST_CODE_LENGTH, normalizeGuestCode } from "#shared/utils/guest-access"
import { humanMessage } from "../utils/human-message"

const props = defineProps<{ token: string }>()
const emit = defineEmits<{ joined: [openTripId: string | null] }>()

const uid = useId()
const name = ref("")
const code = ref("")
const joining = ref(false)
const problem = ref<{ field: "name" | "code" | null; text: string } | null>(null)

async function show(field: "name" | "code" | null, text: string) {
  problem.value = { field, text }
  await nextTick()
  if (field) document.getElementById(`${uid}-${field}`)?.focus()
}

async function join() {
  if (joining.value) return
  problem.value = null
  if (!name.value.trim()) return show("name", "Enter your name, so the others know who joined.")
  if (normalizeGuestCode(code.value).length !== GUEST_CODE_LENGTH) {
    return show("code", `The code has ${GUEST_CODE_LENGTH} letters and numbers.`)
  }
  joining.value = true
  try {
    const { openTripId } = await $fetch(`/api/shared/${props.token}/join`, {
      method: "POST",
      body: { name: name.value, code: code.value },
    })
    emit("joined", openTripId)
  } catch (e: unknown) {
    const { statusCode, data } = e as { statusCode?: number; data?: { message?: string } }
    await show(
      statusCode === 403 ? "code" : null,
      statusCode === 429
        ? "Too many tries. Wait a while, then try again."
        : humanMessage(data?.message, "Couldn't join. Check your connection and try again."),
    )
  } finally {
    joining.value = false
  }
}

const fieldClass =
  "mt-1 block min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3 text-base text-sand-900 input-focus"
</script>

<template>
  <form
    class="mx-auto max-w-sm rounded-2xl border border-sand-200 bg-white p-5 sm:p-6"
    novalidate
    @submit.prevent="join"
  >
    <h1 class="font-display text-2xl text-sand-900">Join this trip</h1>
    <p class="mt-2 text-sm text-sand-600">
      Enter the code from the person who sent you the link. You don't need an account.
    </p>

    <label :for="`${uid}-name`" class="mt-5 block text-sm font-medium text-sand-700">
      Your name
    </label>
    <input
      :id="`${uid}-name`"
      v-model="name"
      type="text"
      autocomplete="given-name"
      maxlength="40"
      :aria-invalid="problem?.field === 'name' || undefined"
      :aria-describedby="problem ? `${uid}-problem` : undefined"
      :class="fieldClass"
    />

    <label :for="`${uid}-code`" class="mt-4 block text-sm font-medium text-sand-700">Code</label>
    <input
      :id="`${uid}-code`"
      v-model="code"
      type="text"
      autocomplete="off"
      autocapitalize="characters"
      autocorrect="off"
      spellcheck="false"
      maxlength="20"
      placeholder="ABCD-2345"
      :aria-invalid="problem?.field === 'code' || undefined"
      :aria-describedby="problem ? `${uid}-problem` : undefined"
      :class="fieldClass"
      class="font-mono uppercase tracking-wider placeholder:text-sand-400"
    />

    <p v-if="problem" :id="`${uid}-problem`" role="alert" class="mt-3 text-sm text-red-700">
      {{ problem.text }}
    </p>

    <AppButton
      look="primary"
      type="submit"
      block
      class="mt-5"
      :loading="joining"
      loading-text="Joining…"
    >
      Join
    </AppButton>
  </form>
</template>

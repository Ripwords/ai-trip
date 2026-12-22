<script setup lang="ts">
import { SIGN_IN_ROUTE } from "../../utils/auth-redirect"

useSeoMeta({
  title: "Trip invite",
  description: "Join a trip on Plantrip.",
  robots: "noindex, nofollow",
})

// Signed-out visitors never reach this page: `auth.global.ts` sends them to
// sign in, which says why, and brings them back here.
const route = useRoute()
const token = String(route.params.token)
const signInPath = `${SIGN_IN_ROUTE}?${new URLSearchParams({ redirect: route.path }).toString()}`

const toast = useToast()

type InviteProblem = "wrong-account" | "spent" | "failed"
const problem = ref<{ kind: InviteProblem; message: string } | null>(null)

const HEADINGS: Record<InviteProblem, string> = {
  "wrong-account": "This invite is for someone else",
  spent: "This invite doesn't work any more",
  failed: "Couldn't open your invite",
}

function problemKind(status: number | undefined): InviteProblem {
  if (status === 403) return "wrong-account"
  return status === 400 || status === 410 ? "spent" : "failed"
}

async function join() {
  problem.value = null
  try {
    const { tripId } = await $fetch(`/api/invites/${encodeURIComponent(token)}`, { method: "POST" })
    await navigateTo(`/trips/${tripId}`, { replace: true })
    toast.success("You're on this trip.")
  } catch (e: unknown) {
    const err = e as { statusCode?: number; data?: { message?: string } }
    if (err.statusCode === 401) {
      await navigateTo(signInPath, { replace: true })
      return
    }
    const kind = problemKind(err.statusCode)
    problem.value = {
      kind,
      message:
        kind === "failed"
          ? "Check your connection and try again."
          : humanMessage(err.data?.message, "Ask the person who sent it for a new one."),
    }
  }
}

onMounted(join)
</script>

<template>
  <div class="flex min-h-[80dvh] items-center justify-center px-4 py-8">
    <div
      class="w-full max-w-sm rounded-2xl border border-sand-200 bg-white p-6 text-center shadow-sm sm:p-8"
    >
      <div v-if="problem" role="alert">
        <Icon name="lucide:mail-x" class="mx-auto h-8 w-8 text-sand-600" aria-hidden="true" />
        <h1 class="mt-3 font-display text-xl text-sand-900">{{ HEADINGS[problem.kind] }}</h1>
        <p class="mt-2 break-words text-sm leading-relaxed text-sand-600">{{ problem.message }}</p>
        <div class="mt-6 flex flex-col gap-2">
          <AppButton v-if="problem.kind === 'wrong-account'" look="primary" :to="signInPath">
            Use another account
          </AppButton>
          <AppButton v-else-if="problem.kind === 'failed'" look="primary" @click="join">
            Try again
          </AppButton>
          <AppButton :look="problem.kind === 'spent' ? 'primary' : 'quiet'" to="/dashboard">
            Go to my trips
          </AppButton>
        </div>
      </div>
      <div v-else role="status">
        <Icon
          name="lucide:loader-circle"
          class="mx-auto h-8 w-8 animate-spin text-terra-500"
          aria-hidden="true"
        />
        <p class="mt-3 text-sm text-sand-600">Opening your trip…</p>
      </div>
    </div>
  </div>
</template>

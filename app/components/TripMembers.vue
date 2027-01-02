<script setup lang="ts">
import type { InviteResult } from "~/utils/invite-result"

interface Member {
  id: string
  userId: string | null
  role: string
  status: string
  invitedEmail?: string | null
  expiresAt?: string | null
  isGuest: boolean
  user: { id: string; name: string; email: string; image: string | null } | null
  createdAt: string
}

const props = defineProps<{
  tripId: string
  currentRole: string
  /** A guest sees who is going, and nothing to manage. */
  guest?: boolean
}>()

const emit = defineEmits<{
  changed: []
}>()

const toast = useToast()

const {
  data: members,
  error,
  refresh,
} = await useFetch<Member[]>(`/api/trips/${props.tripId}/members`)
useKeepLastLoaded(members, error, () =>
  toast.error("Couldn't refresh the members. Showing who was here before."),
)

const activeMembers = computed(() => members.value?.filter((m) => m.status === "active") ?? [])
const pendingInvites = computed(() => members.value?.filter((m) => m.status === "pending") ?? [])

const inviteEmail = ref("")
const inviteRole = ref<"editor" | "viewer">("editor")
const showInvite = ref(false)
const inviteError = ref("")
const inviteLoading = ref(false)
/** Set when the invite was saved but its email did not go out. */
const pendingInviteLink = ref<string | null>(null)
const inviteLinkCopied = ref(false)

const { confirm } = useConfirm()
const dayjs = useDayjs()

const vFocus = { mounted: (el: HTMLElement) => el.focus() }

const inviteButton = ref<{ focus: () => void } | null>(null)

async function closeInvite() {
  showInvite.value = false
  inviteError.value = ""
  await nextTick()
  inviteButton.value?.focus()
}

async function handleInvite() {
  if (!inviteEmail.value.trim() || inviteLoading.value) return
  inviteError.value = ""
  inviteLoading.value = true
  pendingInviteLink.value = null
  inviteLinkCopied.value = false
  try {
    const result = await $fetch<InviteResult>(`/api/trips/${props.tripId}/members/invite`, {
      method: "POST",
      body: { email: inviteEmail.value, role: inviteRole.value },
    })
    // The invite exists either way; when its email failed, the inviter needs
    // the link to send it themselves.
    pendingInviteLink.value = inviteLinkToShare(result)
    if (!pendingInviteLink.value) toast.success(`Invite sent to ${inviteEmail.value.trim()}.`)
    inviteEmail.value = ""
    await closeInvite()
    await refresh()
    emit("changed")
  } catch (e: unknown) {
    const err = e as { data?: { message?: string } }
    inviteError.value = humanMessage(
      err.data?.message,
      "Couldn't send the invite. Please try again.",
    )
  } finally {
    inviteLoading.value = false
  }
}

async function copyInviteLink() {
  if (!pendingInviteLink.value) return
  try {
    await navigator.clipboard.writeText(pendingInviteLink.value)
    inviteLinkCopied.value = true
  } catch (e: unknown) {
    console.error("Failed to copy invite link:", e)
    toast.error("Couldn't copy the link. Select it and copy it by hand.")
  }
}

async function handleRemove(member: Member) {
  const name = member.user?.name || member.invitedEmail || "this member"
  const ok = await confirm({
    title: member.status === "pending" ? "Revoke the invite?" : `Remove ${name}?`,
    message:
      member.status === "pending"
        ? `The link sent to ${name} will stop working.`
        : member.isGuest
          ? "They won't be able to open this trip any more, and the code changes so they can't rejoin. What they added stays."
          : "They won't be able to open this trip any more. What they added stays.",
    confirmText:
      member.status === "pending"
        ? "Revoke invite"
        : member.isGuest
          ? "Remove guest"
          : "Remove member",
    destructive: true,
  })
  if (!ok) return

  try {
    await $fetch(`/api/trips/${props.tripId}/members/${member.id}`, {
      method: "DELETE",
    })
    if (member.isGuest) {
      toast.success(`Removed ${name}. Use Share to send the new code to anyone still to join.`)
    }
    await refresh()
    emit("changed")
  } catch (e: unknown) {
    console.error("Failed to remove member:", e)
    toast.error(
      member.status === "pending"
        ? "Couldn't revoke the invite. Please try again."
        : "Couldn't remove the member. Please try again.",
    )
  }
}

async function handleLeave() {
  const ok = await confirm({
    title: "Leave this trip?",
    message: "You won't be able to open it again unless someone invites you back.",
    confirmText: "Leave trip",
    destructive: true,
  })
  if (!ok) return

  try {
    await $fetch(`/api/trips/${props.tripId}/members/leave`, { method: "POST" })
    navigateTo("/dashboard")
  } catch (e: unknown) {
    const err = e as { data?: { message?: string } }
    console.error("Failed to leave:", err.data?.message)
    toast.error(humanMessage(err.data?.message, "Couldn't leave the trip. Please try again."))
  }
}

async function handleChangeRole(memberId: string, newRole: string) {
  try {
    await $fetch(`/api/trips/${props.tripId}/members/${memberId}`, {
      method: "PUT",
      body: { role: newRole },
    })
    toast.success("Role changed.")
    await refresh()
    emit("changed")
  } catch (e: unknown) {
    console.error("Failed to change role:", e)
    toast.error("Couldn't change the role. Please try again.")
    // The select already shows the new value; reload so it matches the server.
    await refresh()
  }
}

function formatExpiry(expiresAt: string | null | undefined): string {
  if (!expiresAt) return ""
  const d = dayjs(expiresAt)
  if (d.isBefore(dayjs())) return "Expired"
  return `Expires ${d.format("MMM D")}`
}

const roleBadgeClass: Record<string, string> = {
  owner: "bg-terra-50 text-terra-700",
  editor: "bg-ocean-50 text-ocean-700",
  viewer: "bg-sand-100 text-sand-700",
}
</script>

<template>
  <div class="rounded-2xl border border-sand-200 bg-white p-4 sm:p-6">
    <div class="flex items-center justify-between gap-3">
      <h3 class="text-base font-semibold text-sand-900">Trip members</h3>
      <AppButton
        v-if="(currentRole === 'owner' || currentRole === 'editor') && !guest && !showInvite"
        ref="inviteButton"
        look="primary"
        icon="lucide:user-plus"
        @click="showInvite = true"
      >
        Invite someone
      </AppButton>
    </div>

    <!-- Invite form -->
    <form
      v-if="showInvite"
      class="mt-4 space-y-3 border-b border-sand-100 pb-4"
      @submit.prevent="handleInvite"
      @keydown.esc="closeInvite"
    >
      <div class="flex flex-wrap gap-2">
        <input
          v-model="inviteEmail"
          v-focus
          type="email"
          autocomplete="email"
          aria-label="Email address"
          placeholder="Email address"
          required
          class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus basis-full sm:flex-1 sm:basis-0"
        />
        <select
          v-model="inviteRole"
          aria-label="Role"
          class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
        >
          <option value="editor">Editor</option>
          <option value="viewer">Viewer</option>
        </select>
      </div>
      <p class="text-sm text-sand-600">Editors can change the plan. Viewers can only look.</p>
      <p v-if="inviteError" role="alert" class="text-sm text-red-700">{{ inviteError }}</p>
      <div class="flex gap-2">
        <AppButton type="submit" look="primary" :loading="inviteLoading" loading-text="Sending…">
          Send invite
        </AppButton>
        <AppButton look="quiet" @click="closeInvite">Cancel</AppButton>
      </div>
    </form>

    <!-- Invite saved but not emailed: hand the link over instead -->
    <div
      v-if="pendingInviteLink"
      role="status"
      class="mt-4 rounded-lg border border-sand-200 bg-sand-50 p-3"
    >
      <p class="text-sm text-sand-700">
        The invite is saved, but its email could not be sent. Share this link with them yourself.
      </p>
      <div class="mt-2 flex min-w-0 items-center gap-2">
        <input
          :value="pendingInviteLink"
          readonly
          aria-label="Invite link"
          class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus flex-1 truncate bg-white text-sand-700"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <AppButton
          class="shrink-0"
          :icon="inviteLinkCopied ? 'lucide:check' : 'lucide:copy'"
          @click="copyInviteLink"
        >
          {{ inviteLinkCopied ? "Copied" : "Copy invite link" }}
        </AppButton>
      </div>
    </div>

    <div v-if="error && !members" role="alert" class="mt-3 space-y-3">
      <p class="text-sm text-sand-700">Couldn't load the members.</p>
      <AppButton @click="refresh()">Try again</AppButton>
    </div>

    <!-- Active members -->
    <div class="mt-4 space-y-1">
      <div
        v-for="member in activeMembers"
        :key="member.id"
        class="flex items-center justify-between gap-2 rounded-lg px-2 py-2"
      >
        <div class="flex min-w-0 items-center gap-2.5">
          <img
            v-if="member.user?.image"
            :src="member.user.image"
            :alt="member.user?.name || ''"
            class="h-7 w-7 shrink-0 rounded-full object-cover"
            referrerpolicy="no-referrer"
          />
          <div
            v-else
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-terra-100 text-sm font-semibold text-terra-700"
          >
            {{ member.user?.name?.charAt(0)?.toUpperCase() || "?" }}
          </div>
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-sand-900">
              {{ member.user?.name || member.invitedEmail }}
            </p>
            <p
              v-if="member.user?.email"
              class="truncate text-sm text-sand-600"
              :title="member.user.email"
            >
              {{ member.user.email }}
            </p>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <select
            v-if="
              currentRole === 'owner' &&
              member.role !== 'owner' &&
              member.status === 'active' &&
              !member.isGuest
            "
            :value="member.role"
            :aria-label="`Role for ${member.user?.name || 'this member'}`"
            class="min-h-11 rounded-lg border border-sand-300 px-2 text-sm text-sand-700 input-focus"
            @change="handleChangeRole(member.id, ($event.target as HTMLSelectElement).value)"
          >
            <option value="editor">Editor</option>
            <option value="viewer">Viewer</option>
          </select>
          <span
            v-else
            class="rounded-full px-2.5 py-0.5 text-sm font-medium"
            :class="(!member.isGuest && roleBadgeClass[member.role]) || 'bg-sand-100 text-sand-700'"
          >
            {{ member.isGuest ? "Guest" : formatType(member.role) }}
          </span>
          <AppButton
            v-if="currentRole === 'owner' && member.role !== 'owner'"
            look="quiet"
            icon="lucide:x"
            :label="`Remove ${member.user?.name || 'this member'}`"
            @click="handleRemove(member)"
          />
        </div>
      </div>
    </div>

    <!-- Pending invites (owner only) -->
    <div
      v-if="pendingInvites.length > 0 && currentRole === 'owner'"
      class="mt-4 border-t border-sand-100 pt-4"
    >
      <h4 class="text-sm font-medium text-sand-900">Waiting to join</h4>
      <div class="mt-2 space-y-1">
        <div
          v-for="invite in pendingInvites"
          :key="invite.id"
          class="flex items-center justify-between gap-2 rounded-lg bg-sand-50 px-3 py-2"
        >
          <div class="flex min-w-0 items-center gap-2.5">
            <div
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-sand-300"
            >
              <Icon name="lucide:mail" class="h-3.5 w-3.5 text-sand-400" />
            </div>
            <div class="min-w-0">
              <p class="truncate text-sm text-sand-700" :title="invite.invitedEmail ?? undefined">
                {{ invite.invitedEmail }}
              </p>
              <p class="text-sm text-sand-600">
                {{ formatType(invite.role) }} · {{ formatExpiry(invite.expiresAt) }}
              </p>
            </div>
          </div>
          <AppButton
            look="quiet-danger"
            class="shrink-0"
            :aria-label="`Revoke the invite to ${invite.invitedEmail}`"
            @click="handleRemove(invite)"
          >
            Revoke
          </AppButton>
        </div>
      </div>
    </div>

    <!-- Leave trip (non-owners only) -->
    <div v-if="currentRole !== 'owner' && !guest" class="mt-4 border-t border-sand-100 pt-4">
      <AppButton look="quiet-danger" icon="lucide:log-out" @click="handleLeave">
        Leave trip
      </AppButton>
    </div>
  </div>
</template>

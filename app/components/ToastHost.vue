<script setup lang="ts">
import type { Toast, ToastType } from "../composables/useToast"

const { toasts, dismiss, pause, resume } = useToast()

function icon(type: ToastType) {
  if (type === "success") return "lucide:check-circle"
  if (type === "error") return "lucide:alert-circle"
  return "lucide:info"
}

// Named handler: an inline multi-statement @click gets reformatted into
// newline-separated statements the Vue template parser can't parse.
function runAction(t: Toast) {
  t.action?.onClick()
  dismiss(t.id)
}

function pauseForMouse(event: PointerEvent, id: number) {
  if (event.pointerType === "mouse") pause(id)
}

/** Focus and the pointer can both hold a message; it carries on once neither does. */
function resumeWhenFree(event: Event, id: number) {
  const row = event.currentTarget
  if (!(row instanceof HTMLElement)) return
  const movedWithin =
    event instanceof FocusEvent &&
    event.relatedTarget instanceof Node &&
    row.contains(event.relatedTarget)
  if (movedWithin) return
  const held =
    event.type === "focusout"
      ? row.matches(":hover") && window.matchMedia("(hover: hover)").matches
      : row.contains(document.activeElement)
  if (!held) resume(id)
}
</script>

<template>
  <Teleport to="body">
    <!-- aria-live=polite for info/success; individual error toasts use role=alert (assertive) -->
    <div
      class="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 px-4 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] sm:inset-x-auto sm:left-4 sm:bottom-20 sm:items-start sm:pb-4"
      aria-live="polite"
    >
      <TransitionGroup
        enter-active-class="duration-200 ease-out motion-reduce:transition-none"
        enter-from-class="translate-y-2 opacity-0"
        enter-to-class="translate-y-0 opacity-100"
        leave-active-class="absolute duration-150 ease-in motion-reduce:transition-none"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <div
          v-for="t in toasts"
          :key="t.id"
          :role="t.type === 'error' ? 'alert' : 'status'"
          class="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border bg-white py-1.5 pr-1.5 pl-4 shadow-lg"
          :class="{
            'border-forest-200': t.type === 'success',
            'border-red-200': t.type === 'error',
            'border-sand-200': t.type === 'info',
          }"
          @pointerenter="pauseForMouse($event, t.id)"
          @pointerleave="resumeWhenFree($event, t.id)"
          @focusin="pause(t.id)"
          @focusout="resumeWhenFree($event, t.id)"
        >
          <Icon
            :name="icon(t.type)"
            class="h-5 w-5 shrink-0"
            :class="{
              'text-forest-500': t.type === 'success',
              'text-red-700': t.type === 'error',
              'text-sand-500': t.type === 'info',
            }"
          />
          <p class="min-w-0 flex-1 py-1 text-sm text-sand-800">{{ t.message }}</p>
          <AppButton v-if="t.action" look="quiet" class="shrink-0" @click="runAction(t)">
            {{ t.action.label }}
          </AppButton>
          <AppButton look="quiet" icon="lucide:x" label="Dismiss message" @click="dismiss(t.id)" />
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

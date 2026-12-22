<script setup lang="ts">
const { isOpen, options, handleConfirm, handleCancel } = useConfirm()

const panel = ref<HTMLElement | null>(null)
useModalA11y(panel, { isOpen, onClose: handleCancel })

// Freeze the page behind the dialog. This one matters most: a destructive
// confirm that slides away under the finger is how people mis-tap "Delete".
useBodyScrollLock(isOpen)
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="duration-150 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="duration-100 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="isOpen" class="fixed inset-0 z-[80] flex items-center justify-center">
        <div class="fixed inset-0 bg-black/40" @click="handleCancel" />
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          aria-describedby="confirm-dialog-message"
          tabindex="-1"
          class="relative z-10 w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl mx-4"
        >
          <h3 id="confirm-dialog-title" class="text-base font-display text-sand-900">
            {{ options.title }}
          </h3>
          <p id="confirm-dialog-message" class="mt-2 text-sm text-sand-500">
            {{ options.message }}
          </p>
          <div class="mt-5 flex justify-end gap-3">
            <AppButton @click="handleCancel">{{ options.cancelText || "Cancel" }}</AppButton>
            <AppButton :look="options.destructive ? 'danger' : 'primary'" @click="handleConfirm">
              {{ options.confirmText || "Confirm" }}
            </AppButton>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

import { ref } from "vue"
import { pausableTimer, type PausableTimer } from "../utils/pausable-timer"

export type ToastType = "info" | "success" | "error"

export interface ToastAction {
  label: string
  onClick: () => void
  /** For an action that stops working after a while: hold that clock too. */
  onPause?: () => void
  onResume?: () => void
}

export interface Toast {
  id: number
  message: string
  type: ToastType
  action?: ToastAction
}

// Module-level singleton state (same pattern as useConfirm)
const toasts = ref<Toast[]>([])
const timers = new Map<number, PausableTimer>()
/** Messages under the pointer or holding focus. */
const held = new Set<number>()
let nextId = 0

export function useToast() {
  function dismiss(id: number) {
    if (held.has(id)) actionOf(id)?.onResume?.()
    const i = toasts.value.findIndex((t) => t.id === id)
    if (i !== -1) toasts.value.splice(i, 1)
    timers.get(id)?.cancel()
    timers.delete(id)
    held.delete(id)
  }

  /** Takes down messages that ask nothing of anyone and nobody is reading. */
  function clearNews(which: (type: ToastType) => boolean = () => true) {
    const done = toasts.value.filter((t) => !t.action && !held.has(t.id) && which(t.type))
    for (const t of done) dismiss(t.id)
  }

  const actionOf = (id: number) => toasts.value.find((t) => t.id === id)?.action

  /** Keeps a message up while someone is reading or reaching for it. */
  function pause(id: number) {
    held.add(id)
    timers.get(id)?.pause()
    actionOf(id)?.onPause?.()
  }

  function resume(id: number) {
    held.delete(id)
    timers.get(id)?.resume()
    actionOf(id)?.onResume?.()
  }

  function notify(
    message: string,
    type: ToastType = "info",
    duration = 4000,
    action?: ToastAction,
  ) {
    if (!action) clearNews((older) => (older === "error") === (type === "error"))
    const id = nextId++
    toasts.value.push({ id, message, type, action })
    if (!import.meta.server && duration > 0) {
      timers.set(
        id,
        pausableTimer(duration, () => dismiss(id)),
      )
    }
    return id
  }

  return {
    toasts,
    notify,
    dismiss,
    clearNews,
    pause,
    resume,
    success: (message: string, duration?: number) => notify(message, "success", duration),
    // Errors linger a little longer and are announced assertively by ToastHost
    error: (message: string, duration = 6000) => notify(message, "error", duration),
    info: (message: string, duration?: number) => notify(message, "info", duration),
    withAction: (
      message: string,
      action: ToastAction,
      type: ToastType = "success",
      duration = 8000,
    ) => notify(message, type, duration, action),
  }
}

import { ref } from "vue"

/** Keeps a stray tap or Escape from throwing away what someone typed in a sheet. */
export function useCloseGuard(opts: {
  isDirty: () => boolean
  isSaving: () => boolean
  close: () => void
}) {
  const asking = ref(false)

  function discard() {
    asking.value = false
    opts.close()
  }

  function keep() {
    asking.value = false
  }

  function tryClose(from: "escape" | "backdrop") {
    if (opts.isSaving()) return
    // Escape twice is deliberate. A second tap outside is as likely to be another slip.
    if (!opts.isDirty() || (asking.value && from === "escape")) return discard()
    asking.value = true
  }

  return { asking, tryClose, keep, discard }
}

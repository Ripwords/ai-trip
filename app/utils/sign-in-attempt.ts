import { ref } from "vue"

/** One trip to Google: busy until the browser leaves, and free again if it never does. */
export function signInAttempt(open: () => Promise<{ error: unknown }>) {
  const pending = ref(false)
  const failed = ref(false)

  async function start() {
    pending.value = true
    failed.value = false
    try {
      const { error } = await open()
      failed.value = !!error
    } catch {
      failed.value = true
    }
    if (failed.value) pending.value = false
  }

  function reset() {
    pending.value = false
  }

  return { pending, failed, start, reset }
}

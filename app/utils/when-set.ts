import { watch, type Ref } from "vue"

/** A lazy component's ref stays null until its script arrives. */
export function whenSet<T>(target: Ref<T | null>): Promise<T> {
  return new Promise((resolve) => {
    const stop = watch(
      target,
      (value) => {
        if (value === null) return
        resolve(value)
        void Promise.resolve().then(() => stop())
      },
      { immediate: true, flush: "post" },
    )
  })
}

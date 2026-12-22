import { onBeforeUnmount, onMounted, ref, type Ref } from "vue"

/** True from Tailwind's `lg` up, where the trip map sits beside the list. False until mounted. */
export function useWideScreen(): Ref<boolean> {
  const wide = ref(false)
  let query: MediaQueryList | undefined
  const update = () => (wide.value = query?.matches ?? false)
  onMounted(() => {
    query = window.matchMedia("(min-width: 1024px)")
    update()
    query.addEventListener("change", update)
  })
  onBeforeUnmount(() => query?.removeEventListener("change", update))
  return wide
}

import type { MaybeRefOrGetter } from "vue"
import { addLayer, removeLayer, type BackLayer } from "../utils/back-layers"

/** Makes the phone's Back button or gesture close this before it leaves the page. */
export function useBackLayer(isOpen: MaybeRefOrGetter<boolean>, close: () => void) {
  if (!import.meta.client) return
  const { $layerOpened } = useNuxtApp()
  const layer: BackLayer = { close }

  watch(
    () => toValue(isOpen),
    (open) => {
      removeLayer(layer)
      if (!open) return
      addLayer(layer)
      $layerOpened()
    },
    { immediate: true },
  )
  onScopeDispose(() => removeLayer(layer))
}

import { nextTick } from "vue"

/** Something open on top of the page. `close` may refuse, or ask first. */
export interface BackLayer {
  close: () => void
}

const layers: BackLayer[] = []

export function addLayer(layer: BackLayer) {
  layers.push(layer)
}

export function removeLayer(layer: BackLayer) {
  const i = layers.lastIndexOf(layer)
  if (i !== -1) layers.splice(i, 1)
}

export const hasLayers = () => layers.length > 0

export const isTopLayer = (layer: BackLayer) => layers.at(-1) === layer

/** For leaving the page. False when one of them refused, or asked first. */
export async function closeAllLayers(): Promise<boolean> {
  for (let top = layers.at(-1); top; top = layers.at(-1)) {
    top.close()
    await nextTick()
    if (layers.includes(top)) return false
  }
  return true
}

/** False when nothing was open, so the press belongs to the page. */
export function closeTopLayer(): boolean {
  const top = layers.at(-1)
  top?.close()
  return top !== undefined
}

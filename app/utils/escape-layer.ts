/**
 * Dialogs listen for Escape before anything inside them can. An element marked
 * `data-escape-layer` closes itself first, so one press closes one thing.
 */
export function innerLayerHasEscape(target: unknown): boolean {
  if (typeof target !== "object" || target === null || !("closest" in target)) return false
  return typeof target.closest === "function" && Boolean(target.closest("[data-escape-layer]"))
}

const openDialogs: symbol[] = []

export function pushDialog(id: symbol) {
  openDialogs.push(id)
}

export function popDialog(id: symbol) {
  const i = openDialogs.lastIndexOf(id)
  if (i !== -1) openDialogs.splice(i, 1)
}

/** Every open dialog hears each key, but only the one on top may act on it. */
export const isTopDialog = (id: symbol) => openDialogs.at(-1) === id

/**
 * Dialogs listen for Escape before anything inside them can. An element marked
 * `data-escape-layer` closes itself first, so one press closes one thing.
 */
export function innerLayerHasEscape(target: unknown): boolean {
  if (typeof target !== "object" || target === null || !("closest" in target)) return false
  return typeof target.closest === "function" && Boolean(target.closest("[data-escape-layer]"))
}

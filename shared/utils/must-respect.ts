export const MUST_RESPECT_MAX = 300

const normal = (text: string) => text.trim().toLowerCase()

export function hasNeed(current: string | null | undefined, need: string): boolean {
  return (current ?? "").split(";").some((part) => normal(part) === normal(need))
}

/**
 * The trip's must respect line with one more need on it. Null when there is
 * nothing to save: the need is already there, or the line has no room for it.
 */
export function mergeMustRespect(current: string | null | undefined, added: string): string | null {
  const need = added.trim()
  const line = current?.trim() ?? ""
  if (!need || hasNeed(line, need)) return null
  const merged = line ? `${line}; ${need}` : need
  return merged.length <= MUST_RESPECT_MAX ? merged : null
}

interface GroupApplyResult {
  applied: number
  total: number
  dayNames: string
  /** Places the map couldn't find in changes that were otherwise applied. */
  unlocated: number
  /** The reason for each change that failed. */
  errors: string[]
}

/** The one message shown after "Apply all". */
export function groupApplyText(result: GroupApplyResult): string {
  const { applied, total, dayNames, unlocated, errors } = result
  const parts = [
    applied === 0
      ? "Nothing was changed."
      : applied === total
        ? `Applied across ${dayNames}.`
        : `Applied ${applied} of ${total} changes (${dayNames}).`,
    ...new Set(errors),
  ]
  if (unlocated > 0) {
    parts.push(`${unlocated} ${unlocated === 1 ? "place" : "places"} couldn't be located.`)
  }
  return parts.join(" ")
}

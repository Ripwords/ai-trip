const RETRY = "Couldn't apply that change. Please try again."

/** Why a suggestion was not applied, in words the traveler can act on. */
export function applyErrorText(error: unknown): string {
  const { statusCode, data } = (error ?? {}) as {
    statusCode?: number
    data?: { message?: string }
  }
  const reason = data?.message
  if (statusCode === 409) {
    return reason ?? "That day has changed since this was suggested. Ask again for a new version."
  }
  if (statusCode === 422) return reason ?? "Couldn't find that place on Google Maps."
  if (statusCode === 400 && reason?.startsWith("That day already has")) return `${reason}.`
  return RETRY
}

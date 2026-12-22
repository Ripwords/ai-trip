export const PARTY_SIZE_MIN = 1

/**
 * Upper bound on a party size, applied by the forms, by the request schema and by
 * `clampPartySize` when reading stored values.
 *
 * `preferences` is a jsonb column, so a row written before this field existed can hold
 * any JSON at all. A `partySize` of 1e9 reaching a prompt as "1000000000 travelers" is
 * worse than no party size, hence the clamp on the read path rather than trust in the
 * write path.
 */
export const PARTY_SIZE_MAX = 50

export const PARTY_SIZE_HINT = `Enter a whole number from ${PARTY_SIZE_MIN} to ${PARTY_SIZE_MAX}, or leave it blank.`

/** The traveller count, null when left blank, undefined when it can't be used. */
export function parsePartySize(value: string | number): number | null | undefined {
  const raw = String(value).trim()
  if (!raw) return null
  const count = Number(raw)
  return Number.isInteger(count) && count >= PARTY_SIZE_MIN && count <= PARTY_SIZE_MAX
    ? count
    : undefined
}

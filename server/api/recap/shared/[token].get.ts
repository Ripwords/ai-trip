import { findSharedRecap } from "../../../lib/recap-public"

export default defineEventHandler(async (event) => {
  const share = await findSharedRecap(event)
  return {
    recap: share.snapshot,
    displayName: share.displayName,
    version: share.updatedAt.getTime(),
  }
})

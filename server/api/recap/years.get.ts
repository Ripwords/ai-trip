import { loadRecapInput } from "../../lib/recap-data"
import { qualifyingYears } from "#shared/utils/recap"

/** Years with a recap, newest first — what the Travel history card offers. */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  return { years: qualifyingYears(await loadRecapInput(session.user.id), new Date()) }
})

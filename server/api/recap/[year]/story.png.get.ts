import { loadRecapInput } from "../../../lib/recap-data"
import { sendRecapImage, shareBodySchema, yearParamsSchema } from "../../../lib/recap-share"
import { buildYearRecap, qualifyingYears } from "#shared/utils/recap"

/** The owner's live story image, for Save image — works without sharing. */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { year } = await getValidatedRouterParams(event, (p) =>
    parseParamsOrFail(p, yearParamsSchema.parse, "That isn't a year we can show."),
  )
  const { displayName } = await getValidatedQuery(event, (q) =>
    shareBodySchema.parse({ displayName: (q as { name?: string }).name ?? null }),
  )
  const now = new Date()
  const input = await loadRecapInput(session.user.id)
  if (!qualifyingYears(input, now).includes(year)) {
    throw createError({ statusCode: 404, message: `No travel recorded for ${year} yet.` })
  }
  setResponseHeader(event, "Content-Disposition", `attachment; filename="plantrip-${year}.png"`)
  return sendRecapImage(
    event,
    buildYearRecap(input, year, now),
    displayName,
    "story",
    "private, no-store",
  )
})

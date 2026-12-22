import "zod/compile"
import { z } from "zod"
import { ownsDevice } from "../../../../lib/reminder-data"

const bodySchema = z.object({ endpoint: z.string().max(2000) })

/** Whether this browser's notifications go to the person signed in. A POST keeps the address out of logs. */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { endpoint } = await readValidatedBody(event, bodySchema.parse)
  return { mine: await ownsDevice(session.user.id, endpoint) }
})

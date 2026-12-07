import { findSharedRecap } from "../../../../lib/recap-public"
import { sendRecapImage } from "../../../../lib/recap-share"

// og.png, og-<version>.png or story.png. The version lives in the path, not a
// query string, because link-preview URLs lose their query on the way through
// the SEO head pipeline — and re-sharing must change the URL so crawlers refetch.
const IMAGE = /^(og|story)(?:-\d+)?\.png$/

export default defineEventHandler(async (event) => {
  const format = IMAGE.exec(getRouterParam(event, "image") ?? "")?.[1]
  if (format !== "og" && format !== "story") {
    throw createError({ statusCode: 404, message: "No such recap image" })
  }
  const share = await findSharedRecap(event)
  return sendRecapImage(event, share.snapshot, share.displayName, format, "public, max-age=300")
})

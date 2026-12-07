import { randomBytes } from "node:crypto"
import type { H3Event } from "h3"
import { getRequestURL } from "h3"
import { z } from "zod"
import { renderRecapImage, type RecapFonts, type RecapImageFormat } from "./recap-image"
import { MAX_DISPLAY_NAME, type YearRecap } from "#shared/utils/recap"

export const yearParamsSchema = z.object({ year: z.coerce.number().int().min(1970).max(9999) })
export const tokenParamsSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{22}$/) })
export const shareBodySchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(MAX_DISPLAY_NAME)
    .nullable()
    .transform((v) => (v ? v : null)),
})

export function newShareToken(): string {
  return randomBytes(16).toString("base64url")
}

export function shareUrl(event: H3Event, token: string): string {
  return `${getRequestURL(event).origin}/r/${token}`
}

let fonts: Promise<RecapFonts> | null = null

/** DM Sans from server/assets, read once per process. */
function loadFonts(): Promise<RecapFonts> {
  fonts ??= (async () => {
    const storage = useStorage("assets:server")
    const [regular, bold] = await Promise.all([
      storage.getItemRaw<Buffer>("fonts/dm-sans-400.woff"),
      storage.getItemRaw<Buffer>("fonts/dm-sans-700.woff"),
    ])
    if (!regular || !bold) throw new Error("Recap fonts are missing from server assets")
    return { regular, bold }
  })().catch((error: unknown) => {
    fonts = null
    throw error
  })
  return fonts
}

export async function sendRecapImage(
  event: H3Event,
  recap: YearRecap,
  displayName: string | null,
  format: RecapImageFormat,
  cacheControl: string,
): Promise<Buffer> {
  const png = await renderRecapImage(recap, { format, displayName, fonts: await loadFonts() })
  setResponseHeaders(event, { "Content-Type": "image/png", "Cache-Control": cacheControl })
  return png
}

export interface VapidDetails {
  subject: string
  publicKey: string
  privateKey: string
}

/** Null when no keys are set: push is then off, and nothing offers it. */
export function vapidDetails(env: NodeJS.ProcessEnv = process.env): VapidDetails | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = env.VAPID_PRIVATE_KEY?.trim()
  if (!publicKey || !privateKey) return null
  // Push services want a contact, and Apple refuses one on localhost.
  const site = env.NUXT_PUBLIC_BETTER_AUTH_URL ?? ""
  const subject = site.startsWith("https://") ? site : "https://www.plantrip.my"
  return { subject, publicKey, privateKey }
}

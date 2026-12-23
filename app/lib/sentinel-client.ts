import { sentinelClient } from "@better-auth/infra/client"

export const { fetchPlugins } = sentinelClient({
  identifyUrl: process.env.BETTER_AUTH_IDENTIFY_URL,
})

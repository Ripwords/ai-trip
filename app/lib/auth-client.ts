import { createAuthClient } from "better-auth/vue"
import { adminClient } from "better-auth/client/plugins"
import { lazySentinelClient } from "./lazy-sentinel"

export const authClient = createAuthClient({
  plugins: [adminClient(), lazySentinelClient()],
})

import { SAVED_CACHE } from "#shared/utils/saved-copies"
import { authClient } from "../lib/auth-client"
import { signInAttempt } from "../utils/sign-in-attempt"

interface SignInTarget {
  callbackURL: string
  errorCallbackURL: string
}

const DASHBOARD: SignInTarget = { callbackURL: "/dashboard", errorCallbackURL: "/auth/error" }

/** `target` is read on the click, because it can depend on the address at that moment. */
export function useGoogleSignIn(target: () => SignInTarget = () => DASHBOARD) {
  const attempt = signInAttempt(async () => {
    // The first dashboard can arrive from the worker before the layout checks the account.
    try {
      await window.caches?.delete(SAVED_CACHE)
    } catch {
      // Storage can be unavailable even when sign-in works.
    }
    return authClient.signIn.social({ provider: "google", ...target() })
  })

  // Back from Google's page restores this one exactly as it was left, still busy.
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) attempt.reset()
  }
  onMounted(() => window.addEventListener("pageshow", onPageShow))
  onBeforeUnmount(() => window.removeEventListener("pageshow", onPageShow))

  return attempt
}

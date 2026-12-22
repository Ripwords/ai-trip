import {
  AUTH_ERROR_ROUTE,
  RETURN_TO_PARAM,
  SIGNED_IN_HOME,
  sanitizeReturnPath,
} from "./auth-redirect"

/** Why someone was asked to sign in. An invite never names its trip: the link can be forwarded. */
export function signInReason(redirect: string | null): string | null {
  const path = sanitizeReturnPath(redirect)
  if (!path) return null
  if (/^\/shared\/[^/?#]+\?(.*&)?copy=1(&|$)/.test(path)) return "Sign in to copy this trip"
  if (/^\/invite\/[^/?#]+/.test(path)) return "Sign in to join this trip"
  return null
}

/** The page for a failed sign-in, holding on to where the visitor was going. */
export function authErrorPath(target: string): string {
  if (target === SIGNED_IN_HOME) return AUTH_ERROR_ROUTE
  return `${AUTH_ERROR_ROUTE}?${new URLSearchParams({ [RETURN_TO_PARAM]: target }).toString()}`
}

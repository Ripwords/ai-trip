import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"
import { signedOutDestination } from "./utils/auth-redirect"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const shared = read("./pages/shared/[token].vue")
const invite = read("./pages/invite/[token].vue")
const signIn = read("./pages/sign-in.vue")
const consent = read("./pages/oauth/consent.vue")
const authError = read("./pages/auth/error.vue")

describe("shared trip page", () => {
  it("opens on the day worth seeing", () => {
    expect(shared).toContain("openingDay(sortedDays.value, today.value)")
  })
  it("shows no map for a day with nothing on it", () => {
    expect(shared).toMatch(/v-if="mappable"/)
  })
  it("tells a dead link apart from a failed load", () => {
    expect(shared).toContain("Try again")
    expect(shared).toContain("Couldn't load this trip")
    expect(shared).toContain("This link doesn't work any more")
  })
  it("marks the open day without filling it like a main button", () => {
    expect(shared).not.toMatch(/'bg-cta text-white shadow-sm'/)
  })
})

describe("invite page", () => {
  it("sends a signed-out visitor to a page that says why, not straight to Google", () => {
    expect(invite).not.toContain("signIn.social")
    expect(signedOutDestination("/invite/abc")).toBe("sign-in-and-return")
  })
  it("offers another account when the invite is for a different address", () => {
    expect(invite).toContain("Use another account")
  })
  it("calls the way out what the rest of the app calls it", () => {
    for (const page of [invite, consent]) {
      expect(page).toContain("Go to my trips")
      expect(page.toLowerCase()).not.toContain("go to dashboard")
    }
  })
})

describe("sign-in", () => {
  it("gives the reason and keeps the destination when Google fails", () => {
    expect(signIn).toContain("signInReason(")
    expect(signIn).toContain("errorCallbackURL: authErrorPath(")
    expect(authError).toContain("RETURN_TO_PARAM")
  })
  it("doesn't greet a first-time visitor as a returning one", () => {
    expect(signIn).not.toContain("Welcome back")
  })
  it("signs in the same way from every page that offers it", () => {
    for (const path of [
      "./pages/sign-in.vue",
      "./pages/index.vue",
      "./layouts/default.vue",
      "./components/PublicGuide.vue",
    ]) {
      expect(read(path)).toContain("useGoogleSignIn(")
      expect(read(path)).not.toContain("signIn.social")
    }
    expect(read("./composables/useGoogleSignIn.ts")).toContain('"pageshow"')
  })
  it("clears the previous account before sending anyone to Google", () => {
    expect(read("./composables/useGoogleSignIn.ts")).toMatch(
      /await window\.caches\?\.delete\(SAVED_CACHE\)[\s\S]*authClient\.signIn\.social/,
    )
  })
  it("keeps the error code inside closed technical details", () => {
    const inView = authError.replace(/<details class[\s\S]*?<\/details>/, "")
    expect(inView).not.toBe(authError)
    expect(inView).not.toContain("{{ code }}")
  })
})

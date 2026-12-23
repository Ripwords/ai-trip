import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const appSource = readFileSync(fileURLToPath(new URL("./app.vue", import.meta.url)), "utf8")
const nuxtConfigSource = readFileSync(
  fileURLToPath(new URL("../nuxt.config.ts", import.meta.url)),
  "utf8",
)
const splashComponentPath = fileURLToPath(
  new URL("./components/AppSplashScreen.vue", import.meta.url),
)

describe("PWA launch shell", () => {
  it("declares native mobile app launch metadata", () => {
    assert.match(nuxtConfigSource, /name:\s*"apple-mobile-web-app-capable"[\s\S]*?content:\s*"yes"/)
    assert.match(nuxtConfigSource, /name:\s*"mobile-web-app-capable"[\s\S]*?content:\s*"yes"/)
    assert.match(
      nuxtConfigSource,
      /name:\s*"apple-mobile-web-app-title"[\s\S]*?content:\s*"Plantrip"/,
    )
  })

  it("ships its own worker, and never reloads the page to update it", () => {
    assert.match(nuxtConfigSource, /strategies:\s*"injectManifest"/)
    assert.match(nuxtConfigSource, /registerPlugin:\s*false/)
    assert.doesNotMatch(nuxtConfigSource, /selfDestroying/)
  })

  it("never gives two versions of a script the same file name", () => {
    assert.match(nuxtConfigSource, /entryImportMap:\s*false/)
  })

  it("mounts an app-rendered splashscreen before the routed page", () => {
    assert.ok(existsSync(splashComponentPath), "AppSplashScreen.vue should exist")
    assert.match(appSource, /<AppSplashScreen\s*\/>[\s\S]*?<NuxtRouteAnnouncer/)
  })
})

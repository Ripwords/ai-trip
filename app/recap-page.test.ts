import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const recap = read("./pages/recap/[year].vue")
const body = (name: string) => {
  const from = recap.indexOf(`function ${name}(`)
  return recap.slice(from, recap.indexOf("\n}\n", from))
}

describe("sharing a recap", () => {
  it("hands over the new link in the same tap, before anything else is loaded", () => {
    const share = body("share")
    expect(share).toContain("sendLink(link")
    expect(share.indexOf("sendLink(link")).toBeLessThan(share.indexOf("refresh()"))
    expect(share).toContain('toast.success("Link copied.")')
  })

  it("points at the link when the browser refuses to copy it", () => {
    expect(body("share")).toContain("Your link is ready. Copy it from the box below.")
  })

  it("does not copy again when it only updates a live link", () => {
    expect(body("share")).toContain("Shared recap updated.")
  })

  it("names the year in the dialog that stops sharing", () => {
    expect(body("stopSharing")).toMatch(/title: `Stop sharing your \$\{year\.value\} recap\?`/)
  })

  it("has one main button: share first, then copy", () => {
    expect(recap).toMatch(/:look="currentShare \? 'secondary' : 'primary'"/)
    expect(recap.match(/look="primary"/g)?.length).toBe(1)
  })
})

describe("landing page", () => {
  it("keeps every see-through white chip readable in dark mode", () => {
    const landing = readFileSync(new URL("./pages/index.vue", import.meta.url), "utf8")
    const chips = landing.match(/class="[^"]*bg-white\/75[^"]*"/g) ?? []
    expect(chips.length).toBeGreaterThan(0)
    expect(chips.filter((chip) => !chip.includes("dark:bg-white/10"))).toEqual([])
  })
})

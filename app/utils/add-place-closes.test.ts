import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const sheet = read("../components/AddActivityModal.vue")
const page = read("../pages/trips/[id].vue")

const body = (source: string, name: string) => {
  const start = source.indexOf(`function ${name}(`)
  expect(start, name).toBeGreaterThan(-1)
  return source.slice(start, source.indexOf("\n}\n", start))
}

describe("adding a place finishes the job in one press", () => {
  for (const name of ["postStop", "savePlace"]) {
    test(`${name} closes the sheet once the server has it`, () => {
      const source = body(sheet, name)
      expect(source.indexOf(`emit("close")`)).toBeGreaterThan(source.indexOf("await $fetch"))
    })
  }

  test("nothing is left to press afterwards", () => {
    expect(sheet).not.toMatch(/>\s*Done\s*</)
  })

  test("the page shows the new stop and offers Undo", () => {
    const source = body(page, "handleActivityAdded")
    expect(source).toContain("revealStop(")
    expect(source).toContain(`label: "Undo"`)
  })
})

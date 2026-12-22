import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"

const source = readFileSync(new URL("./PlaceSearchInput.vue", import.meta.url), "utf8")

describe("PlaceSearchInput", () => {
  test("gives the listbox a function to count matches, so arrow keys and Escape work", () => {
    expect(source).toMatch(/itemCount: \(\) =>/)
  })
})

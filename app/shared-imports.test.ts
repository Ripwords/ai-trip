import { readdirSync, readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const root = new URL("./", import.meta.url)
const files = readdirSync(root, { recursive: true })
  .map(String)
  .filter((name) => /\.(vue|ts)$/.test(name) && !name.endsWith(".test.ts"))

describe("shared code", () => {
  // A relative path passes the tests and the typecheck, then breaks the production build.
  it("is imported through #shared everywhere in the app", () => {
    const relative = files.filter((name) =>
      /from "(\.\.\/)+shared\//.test(readFileSync(new URL(name, root), "utf8")),
    )
    expect(relative).toEqual([])
  })
})

import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")

describe("the font", () => {
  const css = read("./assets/css/tailwind.css")
  const app = read("./app.vue")

  it("comes from our own server, upright and italic, with optical sizes", () => {
    expect(css).not.toContain("fonts.googleapis.com")
    expect(css).toContain('@import "@fontsource-variable/dm-sans/opsz.css"')
    expect(css).toContain('@import "@fontsource-variable/dm-sans/opsz-italic.css"')
  })

  it("uses the family name the package declares", () => {
    const family = read("../node_modules/@fontsource-variable/dm-sans/opsz.css").match(
      /font-family: '([^']+)'/,
    )?.[1]
    expect(css).toContain(`--font-sans: "${family}"`)
    expect(css).toContain(`--font-display: "${family}"`)
  })

  it("starts downloading before the stylesheet has been read", () => {
    expect(app).toContain("dm-sans-latin-opsz-normal.woff2?url")
    expect(app).toMatch(/rel: "preload"[\s\S]*?as: "font"[\s\S]*?crossorigin/)
  })
})

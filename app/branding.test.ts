import assert from "node:assert/strict"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(vue|ts)$/.test(entry) && !entry.endsWith(".test.ts") ? [path] : []
  })
}

describe("branding", () => {
  it("names the product Plantrip everywhere a user can see it", () => {
    const files = [
      ...sourceFiles(join(root, "app")),
      ...sourceFiles(join(root, "server")),
      join(root, "nuxt.config.ts"),
    ]
    const stale = files.filter((file) => /AI Trip|aitrip\.app/.test(readFileSync(file, "utf8")))
    assert.deepEqual(stale, [], "the old product name is still shown in these files")
  })
})

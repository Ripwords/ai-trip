import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"

const read = (name: string) =>
  readFileSync(new URL(`../components/${name}.vue`, import.meta.url), "utf8")

describe("a stray tap or key never loses typed text", () => {
  for (const name of ["EditActivityModal", "AddActivityModal"]) {
    test(`${name} sends both the backdrop and Escape through the guard`, () => {
      const source = read(name)
      expect(source).toContain(`onClose: () => tryClose("escape")`)
      expect(source).toContain(`@click="tryClose('backdrop')"`)
      expect(source).toContain("<UnsavedBar")
    })
  }
})

test("travel mode choices can take focus, so a Safari click is not lost", () => {
  const source = read("DayHeading")
  const item = source.slice(
    source.indexOf('role="menuitemradio"\n'),
    source.indexOf("choose(option.value)"),
  )
  expect(item).toContain('tabindex="-1"')
})

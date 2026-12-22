import { describe, expect, test } from "bun:test"
import { buttonClass, type ButtonLook } from "./button-class"

const LOOKS: ButtonLook[] = ["primary", "secondary", "quiet", "danger", "quiet-danger"]
const words = (value: string) => value.split(/\s+/)

describe("buttonClass", () => {
  test("every look is easy to tap, readable, round and shows focus", () => {
    for (const look of LOOKS) {
      for (const needed of ["min-h-11", "rounded-full", "text-sm", "focus-ring"]) {
        expect(words(buttonClass(look))).toContain(needed)
      }
    }
  })

  test("only the main action uses the call-to-action colour", () => {
    expect(LOOKS.filter((look) => words(buttonClass(look)).includes("bg-cta"))).toEqual(["primary"])
  })

  test("the confirming delete button is filled red, the one that opens it is not", () => {
    expect(words(buttonClass("danger"))).toContain("bg-red-600")
    expect(words(buttonClass("quiet-danger"))).toContain("text-red-700")
    expect(words(buttonClass("quiet-danger"))).not.toContain("bg-red-600")
  })

  test("an icon on its own is a 44 px circle", () => {
    const icon = words(buttonClass("quiet", { iconOnly: true }))
    expect(icon).toContain("size-11")
    expect(icon.some((word) => word.startsWith("px-"))).toBe(false)
  })

  test("block fills its row", () => {
    expect(words(buttonClass("primary", { block: true }))).toContain("w-full")
    expect(words(buttonClass("primary"))).not.toContain("w-full")
  })
})

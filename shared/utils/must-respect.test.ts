import { describe, expect, it } from "bun:test"
import { mergeMustRespect, MUST_RESPECT_MAX } from "./must-respect"

describe("mergeMustRespect", () => {
  it("starts the line, then adds to it", () => {
    expect(mergeMustRespect(undefined, " Vegetarian ")).toBe("Vegetarian")
    expect(mergeMustRespect("Vegetarian", "No stairs")).toBe("Vegetarian; No stairs")
  })

  it("adds nothing when it is already there, in any case", () => {
    expect(mergeMustRespect("Vegetarian; No stairs", "vegetarian")).toBeNull()
    expect(mergeMustRespect("Vegetarian; No stairs", "NO STAIRS")).toBeNull()
    expect(mergeMustRespect("Vegetarian", "  ")).toBeNull()
  })

  it("does not take part of a longer need for the need itself", () => {
    expect(mergeMustRespect("No nuts in desserts", "No nuts")).toBe("No nuts in desserts; No nuts")
  })

  it("never cuts a need short to make it fit", () => {
    expect(mergeMustRespect("a".repeat(MUST_RESPECT_MAX), "Vegetarian")).toBeNull()
  })
})

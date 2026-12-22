import { describe, expect, test } from "bun:test"
import { movedPage } from "./moved-pages"

describe("old addresses", () => {
  test("Explore opens the map", () => {
    expect(movedPage("/explore", {})).toEqual({ path: "/travels", query: {} })
  })

  test("Travel history opens the history view", () => {
    expect(movedPage("/passport", {})).toEqual({ path: "/travels", query: { view: "history" } })
  })

  test("the rest of the address is kept", () => {
    expect(movedPage("/explore", { country: "JP" })).toEqual({
      path: "/travels",
      query: { country: "JP" },
    })
    expect(movedPage("/passport/", { from: "email" })).toEqual({
      path: "/travels",
      query: { from: "email", view: "history" },
    })
  })

  test("other pages stay where they are", () => {
    for (const path of ["/", "/travels", "/dashboard", "/passports", "/explorer"]) {
      expect(movedPage(path, {})).toBeNull()
    }
  })
})

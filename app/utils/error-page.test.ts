import { expect, test } from "bun:test"
import { errorPage } from "./error-page"

test("a missing page says so and leads back to your trips", () => {
  expect(errorPage(404, true)).toMatchObject({
    title: "We can't find that page",
    button: "Go to my trips",
    to: "/dashboard",
  })
})

test("signed-out visitors go home", () => {
  expect(errorPage(404, false)).toMatchObject({ button: "Go home", to: "/" })
})

test("any other failure is ours, not a missing page", () => {
  for (const status of [500, 503, undefined]) {
    expect(errorPage(status, true).title).toBe("Something went wrong")
  }
})

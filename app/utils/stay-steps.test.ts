import { describe, expect, test } from "bun:test"
import { runStaySteps } from "./stay-steps"

const steps = ["clear dropped nights", "set new nights"]

describe("runStaySteps", () => {
  test("runs every step in order", async () => {
    const ran: string[] = []
    const result = await runStaySteps(
      steps,
      async (s) => void ran.push(s),
      async () => {},
    )
    expect(ran).toEqual(steps)
    expect(result).toBe("saved")
  })

  test("a failure before anything saved leaves the stay unchanged and rolls nothing back", async () => {
    let rolledBack = false
    const result = await runStaySteps(
      steps,
      () => Promise.reject(new Error("offline")),
      async () => void (rolledBack = true),
    )
    expect(result).toBe("unchanged")
    expect(rolledBack).toBe(false)
  })

  test("a failure part way puts the earlier nights back", async () => {
    let rolledBack = false
    const result = await runStaySteps(
      steps,
      async (s) => {
        if (s === steps[1]) throw new Error("offline")
      },
      async () => void (rolledBack = true),
    )
    expect(rolledBack).toBe(true)
    expect(result).toBe("unchanged")
  })

  test("says so when the earlier nights could not be put back", async () => {
    const result = await runStaySteps(
      steps,
      async (s) => {
        if (s === steps[1]) throw new Error("offline")
      },
      () => Promise.reject(new Error("offline")),
    )
    expect(result).toBe("partial")
  })
})

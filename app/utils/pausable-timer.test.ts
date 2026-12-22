import { describe, expect, test } from "bun:test"
import { pausableTimer } from "./pausable-timer"

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe("pausableTimer", () => {
  test("runs once when its time is up", async () => {
    let runs = 0
    pausableTimer(20, () => runs++)
    await wait(60)
    expect(runs).toBe(1)
  })

  test("stops while paused and carries on with the time left", async () => {
    let runs = 0
    const timer = pausableTimer(80, () => runs++)
    await wait(30)
    timer.pause()
    await wait(120)
    expect(runs).toBe(0)
    timer.resume()
    await wait(20)
    expect(runs).toBe(0)
    await wait(80)
    expect(runs).toBe(1)
  })

  test("pausing or resuming twice changes nothing", async () => {
    let runs = 0
    const timer = pausableTimer(30, () => runs++)
    timer.pause()
    timer.pause()
    timer.resume()
    timer.resume()
    await wait(80)
    expect(runs).toBe(1)
  })

  test("a cancelled timer never runs, even if resumed", async () => {
    let runs = 0
    const timer = pausableTimer(20, () => runs++)
    timer.pause()
    timer.cancel()
    timer.resume()
    await wait(50)
    expect(runs).toBe(0)
  })
})

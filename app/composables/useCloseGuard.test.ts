import { describe, expect, test } from "bun:test"
import { useCloseGuard } from "./useCloseGuard"

function setup(state = { dirty: false, saving: false }) {
  let closed = 0
  const guard = useCloseGuard({
    isDirty: () => state.dirty,
    isSaving: () => state.saving,
    close: () => closed++,
  })
  return { state, guard, closed: () => closed }
}

describe("useCloseGuard", () => {
  test("closes at once when nothing was typed", () => {
    const { guard, closed } = setup()
    guard.tryClose("backdrop")
    expect(closed()).toBe(1)
  })

  test("asks instead of closing when there is typed text", () => {
    const { guard, closed } = setup({ dirty: true, saving: false })
    guard.tryClose("backdrop")
    expect(closed()).toBe(0)
    expect(guard.asking.value).toBe(true)
  })

  test("more taps outside never discard", () => {
    const { guard, closed } = setup({ dirty: true, saving: false })
    guard.tryClose("backdrop")
    guard.tryClose("backdrop")
    expect(closed()).toBe(0)
  })

  test("a second Escape discards, so Escape always gets you out", () => {
    const { guard, closed } = setup({ dirty: true, saving: false })
    guard.tryClose("escape")
    guard.tryClose("escape")
    expect(closed()).toBe(1)
    expect(guard.asking.value).toBe(false)
  })

  test("does nothing while a save is in flight", () => {
    const { guard, closed } = setup({ dirty: true, saving: true })
    guard.tryClose("escape")
    expect(closed()).toBe(0)
    expect(guard.asking.value).toBe(false)
  })

  test("keep editing withdraws the question", () => {
    const { guard, closed } = setup({ dirty: true, saving: false })
    guard.tryClose("escape")
    guard.keep()
    expect(guard.asking.value).toBe(false)
    expect(closed()).toBe(0)
  })
})

import { beforeEach, describe, expect, test } from "bun:test"
import { useToast } from "./useToast"

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const toast = useToast()

beforeEach(() => {
  while (toast.toasts.value[0]) toast.dismiss(toast.toasts.value[0].id)
})

describe("messages", () => {
  test("a message stays while it is being read, then leaves", async () => {
    const id = toast.notify("Saved.", "info", 40)
    toast.pause(id)
    await wait(90)
    expect(toast.toasts.value.map((item) => item.id)).toEqual([id])
    toast.resume(id)
    await wait(90)
    expect(toast.toasts.value).toEqual([])
  })

  test("whatever Undo is holding back waits with its message", () => {
    const calls: string[] = []
    const id = toast.withAction("Deleted.", {
      label: "Undo",
      onClick: () => {},
      onPause: () => calls.push("pause"),
      onResume: () => calls.push("resume"),
    })
    toast.pause(id)
    toast.resume(id)
    expect(calls).toEqual(["pause", "resume"])
  })
})

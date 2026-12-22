import { beforeEach, describe, expect, test } from "bun:test"
import { useConfirm } from "./useConfirm"
import { useToast } from "./useToast"

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const toast = useToast()

beforeEach(() => {
  while (toast.toasts.value[0]) toast.dismiss(toast.toasts.value[0].id)
})

describe("messages", () => {
  test("closing a message that was being read lets its delete go ahead", () => {
    const calls: string[] = []
    const id = toast.withAction("Deleted.", {
      label: "Undo",
      onClick: () => {},
      onPause: () => calls.push("held"),
      onResume: () => calls.push("released"),
    })
    toast.pause(id)
    toast.dismiss(id)
    expect(calls).toEqual(["held", "released"])
  })

  test("closing a message nobody was reading leaves its clock alone", () => {
    const calls: string[] = []
    const onResume = () => calls.push("released")
    toast.dismiss(toast.withAction("Deleted.", { label: "Undo", onClick: () => {}, onResume }))
    expect(calls).toEqual([])
  })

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

  const shown = () => toast.toasts.value.map((item) => item.message)
  const undo = { label: "Undo", onClick: () => {} }

  test("news replaces older news, so messages don't pile up over the page", () => {
    toast.success("Saved one.")
    toast.success("Saved two.")
    toast.info("Copied.")
    expect(shown()).toEqual(["Copied."])
    toast.error("Couldn't save.")
    toast.error("Couldn't copy.")
    expect(shown()).toEqual(["Copied.", "Couldn't copy."])
  })

  test("a message with a button is never pushed out", () => {
    toast.withAction("Deleted.", undo)
    toast.success("Saved.")
    toast.withAction("Moved.", undo)
    expect(shown()).toEqual(["Deleted.", "Saved.", "Moved."])
  })

  test("a message being read is never pushed out", () => {
    toast.pause(toast.success("Saved one."))
    toast.success("Saved two.")
    expect(shown()).toEqual(["Saved one.", "Saved two."])
  })

  test("a question clears old messages off its buttons, but keeps Undo", () => {
    toast.success("Saved.")
    toast.error("Couldn't copy.")
    toast.withAction("Deleted.", undo)
    const { confirm, handleCancel } = useConfirm()
    void confirm({ title: "Remove?", message: "" })
    expect(shown()).toEqual(["Deleted."])
    handleCancel()
  })
})

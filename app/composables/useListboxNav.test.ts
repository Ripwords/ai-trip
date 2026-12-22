import { describe, expect, test } from "bun:test"
import { useListboxNav } from "./useListboxNav"

function pressEscape(matches: number) {
  let prevented = false
  let closed = false
  const { onKeydown } = useListboxNav({
    itemCount: () => matches,
    onSelect: () => {},
    onClose: () => {
      closed = true
    },
  })
  onKeydown({ key: "Escape", preventDefault: () => (prevented = true) } as unknown as KeyboardEvent)
  return { prevented, closed }
}

describe("useListboxNav Escape", () => {
  test("claims the key while matches are showing, so the form around it stays open", () => {
    expect(pressEscape(3)).toEqual({ prevented: true, closed: true })
  })

  test("leaves the key to the form when there is nothing to close", () => {
    expect(pressEscape(0).prevented).toBe(false)
  })
})

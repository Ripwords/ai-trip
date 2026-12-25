import { expect, it } from "bun:test"
import { effectScope, nextTick, ref } from "vue"
import { useRefreshOnChange } from "./useRefreshOnChange"

const settle = async () => {
  await nextTick()
  await new Promise((r) => setTimeout(r, 5))
}

function setup(first: string | null) {
  const key = ref(first)
  const loads: string[] = []
  const scope = effectScope()
  scope.run(() =>
    useRefreshOnChange(
      () => key.value,
      () => loads.push(key.value ?? ""),
      0,
    ),
  )
  return { key, loads, scope }
}

it("does not load again on arrival, only once per burst of changes", async () => {
  const { key, loads } = setup(null)
  key.value = "JP"
  await settle()
  expect(loads).toEqual([])
  key.value = "SG"
  await nextTick()
  key.value = "MY"
  await settle()
  expect(loads).toEqual(["MY"])
})

it("stops when the page is left", async () => {
  const { key, loads, scope } = setup("JP")
  key.value = "SG"
  await nextTick()
  scope.stop()
  await settle()
  expect(loads).toEqual([])
})

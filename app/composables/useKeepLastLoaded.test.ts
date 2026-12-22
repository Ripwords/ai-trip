import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ref, shallowRef } from "vue"
import { useKeepLastLoaded } from "./useKeepLastLoaded"

const TRIP = { name: "Tokyo" }

/** Nuxt reports the error, then clears the data. */
function failRefresh(statusCode: number | undefined) {
  const data = shallowRef<typeof TRIP | undefined>(TRIP)
  const error = ref<{ statusCode?: number }>()
  let told = 0
  useKeepLastLoaded(data, error, () => told++)
  error.value = { statusCode }
  data.value = undefined
  return { data, told }
}

describe("useKeepLastLoaded", () => {
  it("keeps the trip on screen and says so when a refresh fails", () => {
    for (const status of [undefined, 500, 429, 401]) {
      const { data, told } = failRefresh(status)
      assert.deepEqual(data.value, TRIP)
      assert.equal(told, 1)
    }
  })

  it("lets go of a trip that was deleted or is no longer shared", () => {
    for (const status of [403, 404]) {
      const { data, told } = failRefresh(status)
      assert.equal(data.value, undefined)
      assert.equal(told, 0)
    }
  })

  it("does not bring data back when it is cleared without an error", () => {
    const data = shallowRef<typeof TRIP | undefined>(TRIP)
    useKeepLastLoaded(data, ref(), () => assert.fail("no failure to report"))
    data.value = undefined
    assert.equal(data.value, undefined)
  })
})

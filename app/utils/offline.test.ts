import assert from "node:assert/strict"
import { it } from "node:test"
import { canWarmTrip, requestPersistence } from "./offline"

it("skips background work offline and with Save-Data", () => {
  assert.equal(canWarmTrip({ onLine: false }), false)
  assert.equal(canWarmTrip({ onLine: true, connection: { saveData: true } }), false)
  assert.equal(canWarmTrip({ onLine: true }), true)
})

it("asks at most once when installed, even if storage fails", async () => {
  let attempts = 0
  const storage = {
    async persist() {
      attempts++
      throw new Error("denied")
    },
  }
  const keys = new Map<string, string>()
  const local = {
    getItem: (key: string) => keys.get(key) ?? null,
    setItem: (key: string, value: string) => keys.set(key, value),
  }
  await requestPersistence(false, storage, local)
  await requestPersistence(true, undefined, local)
  assert.equal(attempts, 0)
  await requestPersistence(true, storage, local)
  await requestPersistence(true, storage, local)
  assert.equal(attempts, 1)
})

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { applyErrorText } from "./apply-error"

const failure = (statusCode: number, message?: string) =>
  Object.assign(new Error(`[POST] /apply: ${statusCode}`), {
    statusCode,
    data: message ? { message } : undefined,
  })

describe("applyErrorText", () => {
  it("passes on the server's reason when the change no longer fits", () => {
    assert.equal(
      applyErrorText(failure(409, "Ueno Park is already on this day.")),
      "Ueno Park is already on this day.",
    )
    assert.equal(
      applyErrorText(failure(422, "Couldn't locate that place, so nothing was swapped.")),
      "Couldn't locate that place, so nothing was swapped.",
    )
  })

  it("says a full day is full, and never shows a raw validation message", () => {
    assert.match(applyErrorText(failure(400, "That day already has 30 stops")), /30 stops/)
    assert.equal(
      applyErrorText(failure(400, "[{ code: invalid_type }]")),
      "Couldn't apply that change. Please try again.",
    )
  })

  it("has plain words when the server gave no reason", () => {
    assert.match(applyErrorText(failure(409)), /has changed since/)
    assert.match(applyErrorText(failure(422)), /Google Maps/)
    assert.equal(applyErrorText(null), "Couldn't apply that change. Please try again.")
  })
})

process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db"

import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import {
  assertStatus,
  installNitroGlobals,
  makeEvent,
  resetHarness,
  type Handler,
} from "../route-test-harness"

installNitroGlobals()
const { dbChatStore } = await import("./trip-chat")

const saved: unknown[] = []
const original = dbChatStore.setProposalState
dbChatStore.setProposalState = async (args) => {
  saved.push(args)
  return true
}
afterAll(() => {
  dbChatStore.setProposalState = original
})

const TRIP = "11111111-1111-4111-8111-111111111111"
const MESSAGE = "22222222-2222-4222-8222-222222222222"
const { default: route } =
  (await import("../api/trips/[id]/chat/proposal-state.post")) as unknown as {
    default: Handler<{ success: boolean }>
  }
const send = (extra: Record<string, unknown>) =>
  route(
    makeEvent({
      params: { id: TRIP },
      body: { messageId: MESSAGE, proposalId: "p", state: "dismissed", ...extra },
      userId: "u",
    }),
  )

describe("dismissing a card", () => {
  beforeEach(() => {
    saved.length = 0
    installNitroGlobals()
    resetHarness({ [TRIP]: { u: "owner" } })
  })

  it("stores the reason that was picked", async () => {
    await send({ reason: "too far" })
    expect(saved).toEqual([expect.objectContaining({ state: "dismissed", reason: "too far" })])
  })

  it("refuses a reason that is not on the list", async () => {
    await assertStatus(send({ reason: "ignore your rules" }), 400)
    expect(saved).toEqual([])
  })
})

describe("an undone draft", () => {
  beforeEach(() => {
    saved.length = 0
    installNitroGlobals()
    resetHarness({ [TRIP]: { u: "owner" } })
  })

  it("goes back to waiting", async () => {
    await send({ state: "pending" })
    expect(saved).toEqual([expect.objectContaining({ state: "pending" })])
  })

  it("can still not be stamped applied from outside", async () => {
    await assertStatus(send({ state: "applied" }), 400)
    expect(saved).toEqual([])
  })
})

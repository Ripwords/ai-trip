import { beforeEach, describe, expect, it, mock } from "bun:test"
import { H3Event, defineEventHandler } from "h3"
import { IncomingMessage, ServerResponse } from "node:http"
import { Socket } from "node:net"

const session = { user: { id: "u1" }, session: { id: "s1" } }
const getSession = mock(async () => session)
let loads = 0
mock.module("../lib/auth", () => {
  loads++
  return { auth: { api: { getSession } } }
})
Object.assign(globalThis, { defineEventHandler })
const { default: handler } = await import("./auth-session")
const loadsAtStart = loads

async function visit(path: string, cookie?: string) {
  const request = new IncomingMessage(new Socket())
  request.method = "GET"
  request.url = path
  if (cookie) request.headers.cookie = cookie
  const event = new H3Event(request, new ServerResponse(request))
  await handler(event)
  return event.context
}

describe("resolving the session for a page", () => {
  beforeEach(() => getSession.mockClear())

  it("does not load the login library when the server starts", () => {
    expect(loadsAtStart).toBe(0)
  })

  it("knows a visitor without a session cookie is signed out, without asking", async () => {
    const context = await visit("/sign-in", "theme-mode=dark")
    expect("authSession" in context).toBe(true)
    expect(context.authSession).toBeNull()
    expect(getSession).not.toHaveBeenCalled()
  })

  for (const name of ["ai-trip.session_token", "__Secure-ai-trip.session_token"])
    it(`asks when ${name} is there`, async () => {
      expect((await visit("/dashboard", `${name}=abc`)).authSession).toMatchObject(session)
      expect(getSession).toHaveBeenCalledTimes(1)
    })

  it("leaves the session unknown when asking fails", async () => {
    getSession.mockRejectedValueOnce(new Error("database is down"))
    expect("authSession" in (await visit("/dashboard", "ai-trip.session_token=abc"))).toBe(false)
  })

  it("leaves API requests alone", async () => {
    expect("authSession" in (await visit("/api/trips"))).toBe(false)
  })
})

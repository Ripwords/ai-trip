import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { createFetch } from "@better-fetch/fetch"
import { lazyFetchPlugin, type FetchPlugin } from "./lazy-sentinel"

function setup(plugins: FetchPlugin[], respond: (request: RequestInit) => Response) {
  const sent: RequestInit[] = []
  const $fetch = createFetch({
    baseURL: "http://localhost",
    plugins: [lazyFetchPlugin(async () => plugins)],
    customFetchImpl: async (_url, init) => {
      sent.push(init ?? {})
      return respond(init ?? {})
    },
  })
  return { $fetch, sent }
}

const stamp: FetchPlugin = {
  id: "stamp",
  name: "stamp",
  hooks: {
    onRequest(context) {
      const headers = new Headers(context.headers)
      headers.set("x-visitor", "abc")
      return { ...context, headers }
    },
  },
}

describe("lazyFetchPlugin", () => {
  it("waits for the real plugin before the request goes out", async () => {
    const { $fetch, sent } = setup([stamp], () => Response.json({ ok: true }))
    await $fetch("/sign-in", { method: "POST", body: { a: 1 } })
    expect(new Headers(sent[0]?.headers).get("x-visitor")).toBe("abc")
  })

  it("lets the real plugin swap a challenged response for the retried one", async () => {
    const solver: FetchPlugin = {
      id: "solver",
      name: "solver",
      hooks: {
        onResponse: (context) =>
          context.response.status === 423
            ? { ...context, response: Response.json({ solved: true }) }
            : context,
      },
    }
    const { $fetch } = setup([stamp, solver], () => new Response(null, { status: 423 }))
    const { data, error } = await $fetch("/sign-in", { method: "POST", body: {} })
    expect(error).toBeNull()
    expect(data).toEqual({ solved: true })
  })

  it("still sends the request when the plugin cannot be loaded, then tries again", async () => {
    let attempts = 0
    const $fetch = createFetch({
      baseURL: "http://localhost",
      plugins: [
        lazyFetchPlugin(async () => {
          attempts++
          throw new Error("chunk gone")
        }),
      ],
      customFetchImpl: async () => Response.json({ ok: true }),
    })
    expect((await $fetch("/sign-out")).data).toEqual({ ok: true })
    expect((await $fetch("/sign-out")).data).toEqual({ ok: true })
    expect(attempts).toBeGreaterThan(1)
  })
})

describe("the sign-in client", () => {
  it("leaves the abuse checks out of every page's first script", () => {
    const client = readFileSync(new URL("./auth-client.ts", import.meta.url), "utf8")
    expect(client).not.toContain("@better-auth/infra")
  })
})

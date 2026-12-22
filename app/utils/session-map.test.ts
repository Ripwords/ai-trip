import { afterEach, describe, expect, it } from "bun:test"
import { sessionMap } from "./session-map"

const real = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage")
function useStorage(storage: Partial<Storage>) {
  Object.defineProperty(globalThis, "sessionStorage", { value: storage, configurable: true })
}
function memoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

afterEach(() => {
  if (real) Object.defineProperty(globalThis, "sessionStorage", real)
  else Reflect.deleteProperty(globalThis, "sessionStorage")
})

describe("sessionMap", () => {
  it("is still there after a reload, and stays gone once deleted", () => {
    useStorage(memoryStorage())
    sessionMap<number>("k").set("a", 1)
    const reloaded = sessionMap<number>("k")
    expect(reloaded.get("a")).toBe(1)
    reloaded.delete("a")
    expect(sessionMap<number>("k").has("a")).toBe(false)
  })

  it("works in the page when storage is full, and leaves no older copy behind", () => {
    const storage = memoryStorage()
    useStorage(storage)
    sessionMap<number>("k").set("a", 1)
    useStorage({
      ...storage,
      setItem: () => {
        throw new Error("QuotaExceededError")
      },
    })
    const map = sessionMap<number>("k")
    map.set("a", 2)
    expect(map.get("a")).toBe(2)
    expect(storage.data.has("k")).toBe(false)
  })

  it("works in the page when storage is blocked", () => {
    Object.defineProperty(globalThis, "sessionStorage", {
      get: () => {
        throw new Error("SecurityError")
      },
      configurable: true,
    })
    const map = sessionMap<number>("k")
    map.set("a", 1)
    expect(map.get("a")).toBe(1)
  })

  it("starts empty when what was stored can't be read", () => {
    const storage = memoryStorage()
    useStorage(storage)
    for (const bad of ["not json", "null", "[1]", "3"]) {
      storage.data.set("k", bad)
      expect(sessionMap("k").has("0")).toBe(false)
    }
  })
})

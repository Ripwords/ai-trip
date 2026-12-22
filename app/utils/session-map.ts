/**
 * A Map that survives a reload of this tab. Storage can be full or blocked, and
 * then it lasts as long as the page does.
 */
export function sessionMap<T>(storageKey: string) {
  const map = new Map<string, T>(read())

  function read(): [string, T][] {
    try {
      const stored: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "{}")
      if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return []
      return Object.entries(stored)
    } catch {
      return []
    }
  }

  function save() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(map)))
    } catch {
      try {
        // The copy already there is out of date now.
        sessionStorage.removeItem(storageKey)
      } catch {
        // Blocked entirely: nothing was stored.
      }
    }
  }

  return {
    get: (key: string) => map.get(key),
    has: (key: string) => map.has(key),
    set(key: string, value: T) {
      map.set(key, value)
      save()
    },
    delete(key: string) {
      map.delete(key)
      save()
    },
  }
}

/**
 * Shared nationality state — survives SSR hydration and is consistent
 * between settings page and visa checker modal.
 */
export function useNationality() {
  const nationality = useState<string | null>("user-nationality", () => null)
  const loading = useState<boolean>("user-nationality-loading", () => false)

  async function fetch() {
    const profile = await $fetch("/api/user/profile")
    nationality.value = profile?.nationality ?? null
  }

  /** Resolves to whether it was saved. */
  async function save(value: string | null): Promise<boolean> {
    loading.value = true
    try {
      await $fetch("/api/user/profile", {
        method: "PUT",
        body: { nationality: value },
      })
      nationality.value = value
      return true
    } catch (e: unknown) {
      console.error("Failed to save nationality:", e)
      return false
    } finally {
      loading.value = false
    }
  }

  return { nationality, loading, fetch, save }
}

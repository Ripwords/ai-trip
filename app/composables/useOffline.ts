/** True while the device or server is unreachable. Kept by app/plugins/service-worker.client.ts. */
export const useOffline = () => useState("offline", () => false)

export const useSavedCopy = () => useState<"saved" | "ready" | null>("saved-copy", () => null)

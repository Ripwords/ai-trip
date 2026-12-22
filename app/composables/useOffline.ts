/** True while the app is showing saved copies. Kept by app/plugins/service-worker.client.ts. */
export const useOffline = () => useState("offline", () => false)

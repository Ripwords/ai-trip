export function canWarmTrip(device: { onLine: boolean; connection?: { saveData?: boolean } }) {
  return device.onLine && !device.connection?.saveData
}

export async function requestPersistence(
  installed: boolean,
  storage: Pick<StorageManager, "persist"> | undefined,
  local: Pick<Storage, "getItem" | "setItem">,
) {
  const asked = "plantrip-persistence-requested"
  try {
    if (!installed || !storage?.persist || local.getItem(asked)) return
    local.setItem(asked, "1")
    await storage.persist()
  } catch {
    // Storage and permission requests can both be disabled.
  }
}

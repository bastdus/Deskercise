/**
 * Persistent storage (docs/STORAGE.md §7.1). `navigator.storage.persist()` is a Window API, so
 * it runs in pages, never in the background.
 */
export interface StorageStatus {
  persisted: boolean | undefined;
  usageBytes: number | undefined;
  quotaBytes: number | undefined;
}

export async function storageStatus(): Promise<StorageStatus> {
  const storage = globalThis.navigator?.storage;
  if (!storage) {
    return { persisted: undefined, usageBytes: undefined, quotaBytes: undefined };
  }
  const [persisted, estimate] = await Promise.all([
    storage.persisted().catch(() => undefined),
    storage.estimate().catch(() => undefined),
  ]);
  return { persisted, usageBytes: estimate?.usage, quotaBytes: estimate?.quota };
}

/** Ask the browser not to evict our data. Resolves to whether it is now persistent. */
export async function requestPersistence(): Promise<boolean> {
  const storage = globalThis.navigator?.storage;
  if (!storage) {
    return false;
  }
  try {
    return (await storage.persisted()) || (await storage.persist());
  } catch {
    return false;
  }
}

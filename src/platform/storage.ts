import { browser } from 'wxt/browser';

/** Keys used in `storage.local` (docs/STORAGE.md §2). */
export type LocalStorageKey = 'critical' | 'runtime';

export async function readLocal(key: LocalStorageKey): Promise<unknown> {
  const items = await browser.storage.local.get(key);
  return items[key];
}

export async function writeLocal(key: LocalStorageKey, value: unknown): Promise<void> {
  await browser.storage.local.set({ [key]: value });
}

export async function removeLocal(key: LocalStorageKey): Promise<void> {
  await browser.storage.local.remove(key);
}

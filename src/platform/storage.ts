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

/** Call `listener` whenever `key` changes in `storage.local`. Returns a function that stops it. */
export function onLocalChange(key: LocalStorageKey, listener: (value: unknown) => void): () => void {
  const handle = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    const change = changes[key];
    if (area === 'local' && change) {
      listener(change.newValue);
    }
  };
  browser.storage.onChanged.addListener(handle);
  return () => browser.storage.onChanged.removeListener(handle);
}

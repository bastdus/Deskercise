import { browser } from 'wxt/browser';

/** Extension pages that can be opened in a tab. */
export type ExtensionPagePath = '/onboarding.html' | '/session.html' | '/options.html';

export async function openOptionsPage(): Promise<void> {
  await browser.runtime.openOptionsPage();
}

export async function openExtensionPage(path: ExtensionPagePath): Promise<void> {
  await browser.tabs.create({ url: browser.runtime.getURL(path) });
}

/** Close the page's own tab or window (`window.close()` is refused for tabs the user opened). */
export async function closeOwnPage(): Promise<void> {
  const tab = await browser.tabs.getCurrent();
  if (tab?.id === undefined) {
    window.close();
    return;
  }
  await browser.tabs.remove(tab.id);
}

/** The extension's version, from the manifest. */
export function appVersion(): string {
  return browser.runtime.getManifest().version;
}

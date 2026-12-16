import { browser } from 'wxt/browser';

/** Extension pages that can be opened in a tab. */
export type ExtensionPagePath = '/onboarding.html' | '/session.html' | '/options.html' | '/share.html';

export async function openOptionsPage(): Promise<void> {
  await browser.runtime.openOptionsPage();
}

/** Open an extension page in a new tab, at a screen of its own (`#/settings`) when given. */
export async function openExtensionPage(path: ExtensionPagePath, hash = ''): Promise<void> {
  await browser.tabs.create({ url: `${browser.runtime.getURL(path)}${hash}` });
}

/** Replace the current page (in its own tab or window) with another extension page. */
export function showExtensionPage(path: ExtensionPagePath): void {
  window.location.assign(browser.runtime.getURL(path));
}

const SESSION_WINDOW = { width: 440, height: 720 };

/** Open the break page in a small window or a tab, for a reminder's session or a new break. */
export async function openSessionPage(sessionId: string | undefined, openIn: 'window' | 'tab'): Promise<void> {
  const url = browser.runtime.getURL(`/session.html${sessionId ? `?session=${sessionId}` : ''}`);
  if (openIn === 'tab') {
    await browser.tabs.create({ url });
    return;
  }
  await browser.windows.create({ url, type: 'popup', focused: true, ...SESSION_WINDOW });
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

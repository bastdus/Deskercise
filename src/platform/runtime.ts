import { browser } from 'wxt/browser';

/** Open the app in a new tab, at one of its screens (`#/settings`). */
export async function openAppTab(hash: string): Promise<void> {
  await browser.tabs.create({ url: `${browser.runtime.getURL('/options.html')}${hash}` });
}

const SESSION_WINDOW = { width: 440, height: 720 };

/** Open the break page in a small window, for a reminder's session or a new break. */
export async function openSessionPage(sessionId: string | undefined): Promise<void> {
  const url = browser.runtime.getURL(`/session.html${sessionId ? `?session=${sessionId}` : ''}`);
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

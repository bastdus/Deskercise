import { openExtensionPage } from '@/platform/runtime';
import { navigate, type Route, routeHash } from '@/ui/router';

/**
 * Where the app is shown: the toolbar popup (D63) or a tab. The popup closes as soon as it loses
 * focus, so whatever needs another window (a file picker, a save dialog) goes through a tab.
 */
export function isPopup(): boolean {
  return document.documentElement.dataset.surface === 'popup';
}

/** Close the popup after opening another window; a tab stays where it is. */
export function closeIfPopup(): void {
  if (isPopup()) {
    window.close();
  }
}

/** Show a screen of the app in a tab, then close the popup: the tab can open a file picker. */
export async function openInTab(route: Route): Promise<void> {
  if (!isPopup()) {
    navigate(route);
    return;
  }
  await openExtensionPage('/options.html', routeHash(route));
  window.close();
}

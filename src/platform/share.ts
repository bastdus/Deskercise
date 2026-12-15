import { browser } from 'wxt/browser';

/** The system share sheet, when it can take an image (mostly Windows, ChromeOS and Safari). */
export function canShareImage(file: File): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
}

/** Resolves false when the user closed the sheet without sharing. */
export async function shareImage(file: File, text: string): Promise<boolean> {
  try {
    await navigator.share({ files: [file], text });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return false;
    }
    throw error;
  }
}

export function canCopyImage(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function';
}

export async function copyImage(png: Blob): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

/** Open a social network's "new post" page in a tab (no host permission involved). */
export async function openShareTab(url: string): Promise<void> {
  if (!url.startsWith('https://')) {
    throw new Error('Only https pages can be opened.');
  }
  await browser.tabs.create({ url });
}

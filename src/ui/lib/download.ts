import { createBrowserDownloads } from '@/platform/downloads';
import { isPopup } from '@/ui/surface';

/** Save text as a file (a share file, a rescue file). */
export function downloadText(fileName: string, text: string, type = 'application/json'): Promise<void> {
  return downloadBlob(fileName, new Blob([text], { type }));
}

/**
 * Save a file. A tab uses the browser's normal download flow (the user may be asked where to
 * save). The popup cannot: a save dialog would close it and lose the file, so it saves straight
 * into the Downloads folder and resolves once the file is written.
 */
export async function downloadBlob(fileName: string, blob: Blob): Promise<void> {
  if (isPopup()) {
    await createBrowserDownloads().save(blob, fileName);
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before the URL is released.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

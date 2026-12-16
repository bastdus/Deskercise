import { browser } from 'wxt/browser';

/** Saves files into the Downloads folder from the background, and deletes the ones it saved. */
export interface BackupDownloads {
  /** Resolves with the download id once the file is complete; rejects if it was interrupted. */
  save(file: Blob, fileName: string): Promise<number>;
  /** Delete a file this extension saved; a file the user moved or deleted is not an error. */
  remove(downloadId: number): Promise<void>;
}

const POLL_MS = 100;
const TIMEOUT_MS = 60_000;

export class DownloadFailedError extends Error {
  constructor(readonly reason: string) {
    super(`Download failed: ${reason}`);
    this.name = 'DownloadFailedError';
  }
}

/** Base64 without building a string per byte: native `toBase64` when present, chunked `btoa` otherwise. */
async function base64Of(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const native = (bytes as Uint8Array & { toBase64?: () => string }).toBase64;
  if (native) {
    return native.call(bytes);
  }
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

/**
 * Chromium's service worker has no `URL.createObjectURL`, so the file goes through a `data:` URL
 * (spiked up to 12 MB, docs/DECISIONS.md D12); Firefox's background page uses a blob URL.
 */
async function urlOf(file: Blob): Promise<{ url: string; release: () => void }> {
  if (typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(file);
    return { url, release: () => URL.revokeObjectURL(url) };
  }
  return { url: `data:${file.type || 'application/octet-stream'};base64,${await base64Of(file)}`, release: () => {} };
}

async function completed(downloadId: number): Promise<void> {
  for (let waited = 0; waited < TIMEOUT_MS; waited += POLL_MS) {
    const [item] = await browser.downloads.search({ id: downloadId });
    if (item?.state === 'complete') {
      return;
    }
    if (!item || item.state === 'interrupted') {
      throw new DownloadFailedError(item?.error ?? 'missing');
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new DownloadFailedError('timeout');
}

export function createBrowserDownloads(): BackupDownloads {
  return {
    async save(file, fileName) {
      const { url, release } = await urlOf(file);
      try {
        const downloadId = await browser.downloads.download({
          url,
          filename: fileName,
          saveAs: false,
          conflictAction: 'uniquify',
        });
        await completed(downloadId);
        return downloadId;
      } finally {
        release();
      }
    },
    async remove(downloadId) {
      await browser.downloads.removeFile(downloadId).catch(() => undefined);
      await browser.downloads.erase({ id: downloadId }).catch(() => undefined);
    },
  };
}

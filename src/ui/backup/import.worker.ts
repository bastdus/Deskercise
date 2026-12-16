/// <reference lib="webworker" />
import { type ImportBatch, importBatches, previewBackup } from '@/core/backup/batches';
import { BACKUP_MAX_BYTES, BACKUP_MAX_COMPRESSED_BYTES, readBackupFile } from '@/core/backup/read';
import { FileTooLargeError, readTextFile } from '@/platform/files';
import type { ReaderRequest, ReaderResponse } from './import-protocol';

/**
 * Reads a backup off the page's thread (docs/JSON_FORMAT.md §5): decompress within the caps,
 * parse a file of up to 100 MB, validate it, then hand it out batch by batch. The page never
 * holds the whole file.
 */
declare const self: DedicatedWorkerGlobalScope;

let batches: Generator<ImportBatch> | undefined;

const reply = (message: ReaderResponse) => self.postMessage(message);

async function read(file: Blob): Promise<ReaderResponse> {
  let text: string;
  try {
    text = await readTextFile(file, { maxBytes: BACKUP_MAX_BYTES, maxCompressedBytes: BACKUP_MAX_COMPRESSED_BYTES });
  } catch (error) {
    return error instanceof FileTooLargeError
      ? {
          type: 'failed',
          issues: [{ key: 'import.backupTooLarge', params: { maxMb: BACKUP_MAX_COMPRESSED_BYTES / 1_048_576 } }],
        }
      : { type: 'failed', issues: [{ key: 'import.notJson' }] };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { type: 'failed', issues: [{ key: 'import.notJson' }] };
  }
  const result = readBackupFile(raw);
  if (!result.ok) {
    return { type: 'failed', issues: result.issues };
  }
  batches = importBatches(result.data);
  return { type: 'preview', preview: previewBackup(result.data) };
}

self.onmessage = (event: MessageEvent<ReaderRequest>) => {
  const request = event.data;
  if (request.type === 'read') {
    batches = undefined;
    void read(request.file).then(reply, () => reply({ type: 'failed', issues: [{ key: 'import.notJson' }] }));
    return;
  }
  const step = batches?.next();
  reply(step && !step.done ? { type: 'batch', batch: step.value } : { type: 'end' });
};

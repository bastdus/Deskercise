import type { BackupPreview, ImportBatch } from '@/core/backup/batches';
import type { ImportIssue } from '@/core/exchange/parse';
import type { ReaderRequest, ReaderResponse } from './import-protocol';

export type ReadOutcome = { ok: true; preview: BackupPreview } | { ok: false; issues: ImportIssue[] };

/** The page's side of the reader worker: one request at a time, answered in order. */
export class BackupReader {
  private readonly worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });

  private ask(request: ReaderRequest): Promise<ReaderResponse> {
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (event: MessageEvent<ReaderResponse>) => resolve(event.data);
      this.worker.onerror = (event) => reject(new Error(event.message || 'Backup reader failed'));
      this.worker.postMessage(request);
    });
  }

  async read(file: Blob): Promise<ReadOutcome> {
    const response = await this.ask({ type: 'read', file });
    if (response.type === 'preview') {
      return { ok: true, preview: response.preview };
    }
    return { ok: false, issues: response.type === 'failed' ? response.issues : [{ key: 'import.notJson' }] };
  }

  /** The next batch to send, or undefined at the end. */
  async next(): Promise<ImportBatch | undefined> {
    const response = await this.ask({ type: 'next' });
    return response.type === 'batch' ? response.batch : undefined;
  }

  close(): void {
    this.worker.terminate();
  }
}

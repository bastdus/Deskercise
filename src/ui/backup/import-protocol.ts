import type { BackupPreview, ImportBatch } from '@/core/backup/batches';
import type { ImportIssue } from '@/core/exchange/parse';

/** Messages between the options page and the backup reader worker. */
export type ReaderRequest = { type: 'read'; file: Blob } | { type: 'next' };

export type ReaderResponse =
  | { type: 'preview'; preview: BackupPreview }
  | { type: 'failed'; issues: ImportIssue[] }
  | { type: 'batch'; batch: ImportBatch }
  | { type: 'end' };

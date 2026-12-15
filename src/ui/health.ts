import { sendCommand } from '@/messaging/client';
import type { AppStatus } from '@/messaging/contract';
import { pageStore } from '@/ui/database';

export type PageHealth =
  | { ok: true; status: AppStatus | undefined }
  | { ok: false; status: AppStatus | undefined; pageError: string | undefined };

/**
 * The page-side startup check (docs/STORAGE.md §7.3): wait for the background's diagnosis, then
 * open the read connection. A broken database shows the recovery screen, never a blank page.
 */
export async function checkPageHealth(): Promise<PageHealth> {
  let status: AppStatus | undefined;
  try {
    status = await sendCommand('app.status', {});
  } catch (error) {
    // The background did not answer: the page still tries to work from the database.
    console.error('Deskercise: background unavailable', error);
  }
  if (status?.safeMode) {
    return { ok: false, status, pageError: undefined };
  }
  try {
    await pageStore();
  } catch (error) {
    return { ok: false, status, pageError: error instanceof Error ? error.name : 'UnknownError' };
  }
  return { ok: true, status };
}

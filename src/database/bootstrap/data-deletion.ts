import type { DatabaseStartResult } from './open-encrypted-database';

/**
 * Everything Memento keeps on the phone, for "Delete all data" (O-033). Wired to the device in
 * `src/services/data/device-data.ts`.
 */
export interface DeviceData {
  /** Whether the user confirmed a deletion that has not finished yet. */
  isDeletionPending(): Promise<boolean>;
  setDeletionPending(pending: boolean): Promise<void>;
  /** Whether an older database that could not be opened was kept aside (O-019). */
  hasQuarantinedDatabase(): Promise<boolean>;
  /** Each part of the data, on its own: one that fails must not keep the others. */
  readonly deletions: readonly (() => Promise<void>)[];
}

/**
 * Finishes a deletion the user confirmed, then opens the database, which is new and empty after
 * one. Deleting only happens here, before anything is open. The request is stored first and
 * cleared last, so a deletion cut short by a crash or a full battery goes on at the next start
 * instead of leaving data behind, or a database whose key is gone.
 *
 * Until everything is deleted nothing is opened; the user can try again.
 */
export async function startAfterDeletion(
  data: Pick<DeviceData, 'isDeletionPending' | 'setDeletionPending' | 'deletions'>,
  open: () => Promise<DatabaseStartResult>,
): Promise<DatabaseStartResult> {
  if (await data.isDeletionPending()) {
    let complete = true;
    for (const remove of data.deletions) {
      try {
        await remove();
      } catch {
        complete = false;
      }
    }
    try {
      if (complete) await data.setDeletionPending(false);
    } catch {
      complete = false;
    }
    if (!complete) return { status: 'error', reason: 'deletion-unfinished' };
  }
  return open();
}

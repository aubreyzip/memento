import type { ClosableSqlDatabase } from '@/database/connection/sql-database';
import { DatabaseNewerThanAppError } from '@/database/migrations/run-migrations';
import { MEDIA_ENCRYPTION, mediaPaths, type MediaVariant } from '@/domain/attachments';
import type { BackupScope } from '@/domain/backup';
import { mediaAad, type MediaCipher } from '@/features/photos/media-cipher';
import type { MediaStore } from '@/features/photos/ports';
import type { BackupMemberName, BackupRow } from '@/repositories/backup-repository';
import {
  stageRecords,
  type RestoreRepository,
  type StagedRecords,
} from '@/repositories/restore-repository';

import {
  BackupFormatError,
  checkBackupHeader,
  decodeJson,
  openBackup,
  type OpenBackup,
} from './backup-format';
import type { BackupCrypto, BackupFiles, BackupSource, PickedBackup } from './ports';

/** What the user sees before confirming (FR-104). */
export type BackupSummary = {
  /** UTC ISO-8601. */
  createdAt: string;
  collections: number;
  entries: number;
  photos: number;
  /** The collection of a `collection` backup, and whether this phone already has it (FR-106). */
  collection: { name: string; exists: boolean } | null;
};

export type RestoreProgress =
  { step: 'opening' } | { step: 'checking' | 'photos'; done: number; total: number };

/** The restore was stopped before it changed anything. */
export class RestoreCancelledError extends Error {
  constructor() {
    super('Restore cancelled');
    this.name = 'RestoreCancelledError';
  }
}

/** A photo's ID in the backup and the new one it gets on this phone. */
type RestoredPhoto = { backupId: string; id: string };

/** A backup that was opened and checked completely. Close it when it is no longer needed. */
export type CheckedBackup = {
  summary: BackupSummary;
  records: StagedRecords;
  photos: RestoredPhoto[];
  read: OpenBackup['read'];
  close: () => void;
};

type RunOptions = { signal?: AbortSignal; onProgress?: (progress: RestoreProgress) => void };

const VARIANTS: readonly MediaVariant[] = ['original', 'thumbnail'];

const stopIfCancelled = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new RestoreCancelledError();
};

/**
 * Restores full backups and imports collections (FR-104 to FR-106, FR-108, SDD §10.4). `check`
 * opens and validates all of the file without writing anything; `apply` then replaces the data on
 * this phone, or `importCollection` adds to it.
 *
 * Photos cannot be part of the database transaction, so they get new IDs: restored files never
 * overwrite live ones, even when the backup was made on this phone. Before the first file is
 * written, the live database records every photo file that may end up without a row, both the old
 * and the new ones. `cleanUp` deletes those that have none, after a restore and at each start.
 * Whether the restore completed, failed, or the phone switched off, the right files remain.
 * It never looks for unknown files: those may belong to a quarantined database (O-019).
 */
export class RestoreService {
  constructor(
    private readonly deps: {
      live: RestoreRepository;
      /** An empty database in memory, so decrypted records never reach storage. */
      openStaging: () => Promise<ClosableSqlDatabase>;
      media: { cipher: MediaCipher; store: MediaStore };
      crypto: BackupCrypto;
      files: BackupFiles;
      newId: () => string;
      now: () => string;
    },
  ) {}

  /** Lets the user choose a file and checks that it is a backup this app reads; null: cancelled. */
  async pick(): Promise<PickedBackup | null> {
    const picked = await this.deps.files.pick();
    if (!picked) return null;
    try {
      const source = this.deps.files.open(picked.fileName);
      try {
        await checkBackupHeader(source);
      } finally {
        source.close();
      }
      return picked;
    } catch (error) {
      await this.discard(picked);
      throw error;
    }
  }

  /** Removes the temporary copy of a picked file. Best effort: it is encrypted. */
  async discard(picked: PickedBackup): Promise<void> {
    await quietly(() => this.deps.files.remove(picked.fileName));
  }

  /** Rejects with `BackupFormatError` when the backup cannot be restored. */
  async check(
    picked: PickedBackup,
    passphrase: string,
    { scope = 'full', signal, onProgress = () => {} }: RunOptions & { scope?: BackupScope } = {},
  ): Promise<CheckedBackup> {
    stopIfCancelled(signal);
    onProgress({ step: 'opening' });
    const source = this.deps.files.open(picked.fileName);
    let open = true;
    const close = () => {
      if (open) source.close();
      open = false;
    };
    try {
      const checked = await this.checkSource(source, passphrase, scope, { signal, onProgress });
      return { ...checked, close };
    } catch (error) {
      close();
      throw error;
    }
  }

  private async checkSource(
    source: BackupSource,
    passphrase: string,
    scope: BackupScope,
    { signal, onProgress }: Required<Pick<RunOptions, 'onProgress'>> & RunOptions,
  ): Promise<Omit<CheckedBackup, 'close'>> {
    const backup = await openBackup(this.deps.crypto, source, passphrase);
    stopIfCancelled(signal);
    const { manifest, read } = backup;
    if (manifest.scope !== scope) {
      throw new BackupFormatError(manifest.scope === 'full' ? 'is-full-backup' : 'is-collection');
    }

    const unread = new Map(manifest.members.map((member) => [member.path, member]));
    const photos: RestoredPhoto[] = [];
    const localize = (member: BackupMemberName, row: BackupRow): BackupRow => {
      if (member !== 'attachments') return row;
      const backupId = String(row.id);
      const { original, thumbnail } = mediaPaths(backupId);
      // The row must describe the photo that is in the file, and no two rows the same one.
      if (unread.get(original)?.sha256 !== row.content_hash || !unread.has(thumbnail)) {
        throw new BackupFormatError('damaged');
      }
      unread.delete(original);
      unread.delete(thumbnail);
      const id = this.deps.newId();
      photos.push({ backupId, id });
      return {
        ...row,
        id,
        relative_path: mediaPaths(id).original,
        thumbnail_path: mediaPaths(id).thumbnail,
        encryption: MEDIA_ENCRYPTION,
      };
    };

    const staging = await this.deps.openStaging();
    let records: StagedRecords;
    try {
      records = await stageRecords(staging, {
        schemaVersion: manifest.schemaVersion,
        read: async (member) => {
          const path = `records/${member}.json`;
          const rows = decodeJson(await read(path));
          if (!Array.isArray(rows) || rows.length !== manifest.counts[member]) {
            throw new BackupFormatError('damaged');
          }
          unread.delete(path);
          return rows;
        },
        localize,
        now: this.deps.now,
      });
    } catch (error) {
      if (error instanceof DatabaseNewerThanAppError) throw new BackupFormatError('unsupported');
      // Everything else, such as a broken constraint, means the content is not usable.
      throw error instanceof BackupFormatError ? error : new BackupFormatError('damaged');
    } finally {
      await quietly(() => staging.close());
    }
    // Every part must belong to a record; nothing may be silently left out.
    if (unread.size > 0) throw new BackupFormatError('damaged');
    const [collection] = records.collections;
    if (
      scope === 'collection' &&
      (records.collections.length !== 1 ||
        records.entries.some((entry) => entry.collection_id !== collection.id))
    ) {
      throw new BackupFormatError('damaged');
    }

    for (const [index, { backupId }] of photos.entries()) {
      stopIfCancelled(signal);
      onProgress({ step: 'checking', done: index, total: photos.length });
      for (const variant of VARIANTS) await read(mediaPaths(backupId)[variant]);
    }
    stopIfCancelled(signal);
    return {
      summary: {
        createdAt: manifest.createdAt,
        collections: records.collections.length,
        entries: records.entries.length,
        photos: photos.length,
        collection:
          scope === 'collection'
            ? {
                name: String(collection.name),
                exists: await this.deps.live.hasCollection(String(collection.id)),
              }
            : null,
      },
      records,
      photos,
      read,
    };
  }

  /**
   * Replaces everything on this phone with a checked backup. Can be stopped until the database
   * is replaced; when this resolves, the restore is complete. If it rejects, the previous data
   * is unchanged.
   */
  async apply(checked: CheckedBackup, options: RunOptions = {}): Promise<void> {
    const { live } = this.deps;
    // The photos of the replaced data lose their rows.
    const replaced = await live.mediaFiles();
    await this.withPhotos(checked, options, replaced, () => live.replaceAll(checked.records));
  }

  /**
   * Adds a checked collection next to what is on this phone (O-029) and resolves to its ID.
   * Stopping and errors are as for `apply`.
   */
  importCollection(checked: CheckedBackup, options: RunOptions = {}): Promise<string> {
    const { live, newId } = this.deps;
    return this.withPhotos(checked, options, [], () =>
      live.importCollection(checked.records, newId),
    );
  }

  /** Writes the photos, then runs `commit`, which gives them their rows in one transaction. */
  private async withPhotos<T>(
    { photos, read }: CheckedBackup,
    { signal, onProgress = () => {} }: RunOptions,
    replaced: readonly string[],
    commit: () => Promise<T>,
  ): Promise<T> {
    const { live, media } = this.deps;
    const written = photos.flatMap(({ id }) => Object.values(mediaPaths(id)));
    try {
      stopIfCancelled(signal);
      const known = [...(await live.pendingFiles()), ...replaced, ...written];
      await live.setPendingFiles([...new Set(known)]);
      for (const [index, { backupId, id }] of photos.entries()) {
        onProgress({ step: 'photos', done: index, total: photos.length });
        for (const variant of VARIANTS) {
          stopIfCancelled(signal);
          const bytes = await read(mediaPaths(backupId)[variant]);
          const sealed = await media.cipher.seal(bytes, mediaAad(id, variant));
          await media.store.write(mediaPaths(id)[variant], sealed);
        }
      }
      stopIfCancelled(signal);
      return await commit();
    } finally {
      await this.cleanUp();
    }
  }

  /** Deletes the photo files that a finished or interrupted restore left without a row. */
  async cleanUp(): Promise<void> {
    await quietly(async () => {
      const { live, media } = this.deps;
      const pending = await live.pendingFiles();
      if (pending.length === 0) return;
      const used = new Set(await live.mediaFiles());
      for (const path of pending) if (!used.has(path)) await media.store.remove(path);
      await live.setPendingFiles([]);
    });
  }
}

async function quietly(task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch {
    // Never decides whether a restore succeeded; tried again at the next start.
  }
}

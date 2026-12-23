import { mediaPaths, type MediaVariant } from '@/domain/attachments';
import { BACKUP_KDF, backupFileName, type BackupKdf, type BackupScope } from '@/domain/backup';
import { bytesToHex, mediaAad, type MediaCipher } from '@/features/photos/media-cipher';
import type { MediaStore } from '@/features/photos/ports';
import { BACKUP_TABLES, type BackupRepository } from '@/repositories/backup-repository';

import { encodeJson, openBackup, writeBackup } from './backup-format';
import type { BackupCrypto, BackupFiles } from './ports';

export type BackupProgress =
  { step: 'preparing' } | { step: 'photos'; done: number; total: number } | { step: 'checking' };

export type CreatedBackup = {
  fileName: string;
  sizeBytes: number;
  collections: number;
  entries: number;
  photos: number;
  /** Photos that could not be opened on this phone, so the backup does not have them. */
  skippedPhotos: number;
};

type CreateOptions = {
  onProgress?: (progress: BackupProgress) => void;
  signal?: AbortSignal;
};

/** The export was stopped because the user left the screen. */
export class BackupCancelledError extends Error {
  constructor() {
    super('Backup cancelled');
    this.name = 'BackupCancelledError';
  }
}

const VARIANTS: readonly MediaVariant[] = ['original', 'thumbnail'];

/**
 * Creates backups of everything (FR-100) or of one collection (FR-101) in the same encrypted
 * format (FR-102, FR-103, O-007, O-028): a logical export of the database and the photos, re-encrypted with a key from the user's password. This phone's database and
 * media keys never enter the file. Never logs content, paths, or the password (NFR-034).
 */
export class BackupService {
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly deps: {
      records: BackupRepository;
      media: { cipher: MediaCipher; store: MediaStore };
      crypto: BackupCrypto;
      files: BackupFiles;
      appVersion: string;
      now: () => Date;
      /** Tests use cheap settings; the app always uses `BACKUP_KDF`. */
      kdf?: BackupKdf;
    },
  ) {}

  /**
   * Writes a backup to the temporary folder and reads all of it back with the same password.
   * Only a backup that opened completely is returned; otherwise nothing is left behind.
   * One at a time: a new export waits until a cancelled one has cleaned up after itself.
   */
  createFull(passphrase: string, options: CreateOptions = {}): Promise<CreatedBackup> {
    return this.enqueue(passphrase, options);
  }

  /** The same for one collection, its entries (archived ones too), and what they use (O-029). */
  createCollection(
    collectionId: string,
    passphrase: string,
    options: CreateOptions = {},
  ): Promise<CreatedBackup> {
    return this.enqueue(passphrase, options, collectionId);
  }

  private enqueue(passphrase: string, options: CreateOptions, collectionId?: string) {
    const run = this.last.then(() => this.create(passphrase, options, collectionId));
    this.last = run.catch(() => {});
    return run;
  }

  private async create(
    passphrase: string,
    options: CreateOptions,
    collectionId: string | undefined,
  ): Promise<CreatedBackup> {
    const scope: BackupScope = collectionId === undefined ? 'full' : 'collection';
    const { records, crypto, files, appVersion, now, kdf = BACKUP_KDF } = this.deps;
    const report = options.onProgress ?? (() => {});
    const stopIfCancelled = () => {
      if (options.signal?.aborted) throw new BackupCancelledError();
    };

    stopIfCancelled();
    report({ step: 'preparing' });
    await files.purge();
    const startedAt = now();
    const fileName = backupFileName(startedAt, scope);
    try {
      const snapshot = await records.snapshot(collectionId);
      const sink = files.create(fileName);
      let photos = 0;
      try {
        const writer = await writeBackup(crypto, sink, passphrase, kdf);
        const all = snapshot.records.attachments;
        const included: typeof all = [];
        for (const [index, row] of all.entries()) {
          stopIfCancelled();
          report({ step: 'photos', done: index, total: all.length });
          const id = String(row.id);
          const photo = await this.readPhoto(id, String(row.content_hash));
          if (!photo) continue;
          for (const variant of VARIANTS) await writer.add(mediaPaths(id)[variant], photo[variant]);
          included.push(row);
        }
        stopIfCancelled();
        photos = included.length;
        // Only photos whose files are in the backup, so it is complete in itself.
        const contents = { ...snapshot.records, attachments: included };
        const counts: Record<string, number> = {};
        for (const { member } of BACKUP_TABLES) {
          await writer.add(`records/${member}.json`, encodeJson(contents[member]));
          counts[member] = contents[member].length;
        }
        await writer.finish({
          scope,
          appVersion,
          schemaVersion: snapshot.schemaVersion,
          createdAt: startedAt.toISOString(),
          counts,
        });
      } finally {
        sink.close();
      }

      report({ step: 'checking' });
      const sizeBytes = await this.verify(fileName, passphrase, stopIfCancelled);
      stopIfCancelled();
      return {
        fileName,
        sizeBytes,
        collections: snapshot.records.collections.length,
        entries: snapshot.records.entries.length,
        photos,
        skippedPhotos: snapshot.records.attachments.length - photos,
      };
    } catch (error) {
      await this.purgeTemporary();
      throw error;
    }
  }

  share(backup: CreatedBackup): Promise<void> {
    return this.deps.files.share(backup.fileName);
  }

  /** Copies the backup to a folder the user picks; false when they cancel. */
  saveToFolder(backup: CreatedBackup): Promise<boolean> {
    return this.deps.files.saveToFolder(backup.fileName);
  }

  /** Removes backups left in the temporary folder. Best effort: they are encrypted. */
  async purgeTemporary(): Promise<void> {
    try {
      await this.deps.files.purge();
    } catch {
      // Tried again at the next start or export.
    }
  }

  /** Both decrypted files of a photo, or null when one is missing, altered, or unreadable. */
  private async readPhoto(
    id: string,
    contentHash: string,
  ): Promise<Record<MediaVariant, Uint8Array> | null> {
    const { cipher, store } = this.deps.media;
    const open = async (variant: MediaVariant) => {
      const file = await store.read(mediaPaths(id)[variant]);
      return file && cipher.open(file, mediaAad(id, variant));
    };
    try {
      const original = await open('original');
      const thumbnail = await open('thumbnail');
      if (!original || !thumbnail) return null;
      const hash = bytesToHex(await this.deps.crypto.sha256(original));
      return hash === contentHash ? { original, thumbnail } : null;
    } catch {
      return null;
    }
  }

  /** Opens the finished file as a restore would and reads every member. Returns its size. */
  private async verify(fileName: string, passphrase: string, stopIfCancelled: () => void) {
    const source = this.deps.files.open(fileName);
    try {
      const backup = await openBackup(this.deps.crypto, source, passphrase);
      for (const { path } of backup.manifest.members) {
        stopIfCancelled();
        await backup.read(path);
      }
      return source.size;
    } finally {
      source.close();
    }
  }
}

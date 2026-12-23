import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import { BACKUP_FILE } from '@/domain/backup';
import type { BackupFiles } from '@/features/backup/ports';

/** In the cache, which Android backup never includes and the system may clear when space is low. */
const FOLDER = 'backups';
/** Where the document picker leaves its copy. */
const PICKER_FOLDER = 'DocumentPicker';
const PICKED_FILE = 'Picked.memento';
const COPY_CHUNK_BYTES = 1024 * 1024;

const folder = () => new Directory(Paths.cache, FOLDER);

/** Accepts only generated names, so no other file can be reached. */
function backupFile(name: string): File {
  if (!/^[0-9A-Za-z-]+\.memento$/.test(name)) throw new Error('Not a backup file name');
  return new File(folder(), name);
}

const wasCancelled = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'ERR_PICKER_CANCELLED';

/**
 * Backup files on the device (O-057). Sharing goes through Expo Sharing. Saving uses Android's
 * own folder picker, which needs no storage permission; unlike sharing, it can confirm that the
 * file was written.
 */
export const expoBackupFiles: BackupFiles = {
  create(name) {
    folder().create({ intermediates: true, idempotent: true });
    const file = backupFile(name);
    file.create({ overwrite: true });
    const handle = file.open(FileMode.WriteOnly);
    return {
      write: (bytes) => handle.writeBytes(bytes),
      close: () => handle.close(),
    };
  },

  open(name) {
    const handle = backupFile(name).open(FileMode.ReadOnly);
    return {
      size: handle.size ?? 0,
      async read(offset, length) {
        handle.offset = offset;
        const bytes = await handle.readBytes(length);
        if (bytes.length !== length) throw new Error('Backup file ended early');
        return bytes;
      },
      close: () => handle.close(),
    };
  },

  async purge() {
    for (const dir of [folder(), new Directory(Paths.cache, PICKER_FOLDER)]) {
      if (dir.exists) dir.delete();
    }
  },

  share: (name) => shareAsync(backupFile(name).uri, { mimeType: BACKUP_FILE.mimeType }),

  async saveToFolder(name) {
    const source = backupFile(name);
    let target: Directory;
    try {
      target = await Directory.pickDirectoryAsync();
    } catch (error) {
      if (wasCancelled(error)) return false;
      throw error;
    }
    const copy = target.createFile(name, BACKUP_FILE.mimeType);
    try {
      const from = source.open(FileMode.ReadOnly);
      try {
        const to = copy.open(FileMode.WriteOnly);
        try {
          for (let left = from.size ?? 0; left > 0;) {
            const chunk = await from.readBytes(Math.min(left, COPY_CHUNK_BYTES));
            if (chunk.length === 0) throw new Error('Backup file ended early');
            await to.writeBytes(chunk);
            left -= chunk.length;
          }
        } finally {
          to.close();
        }
      } finally {
        from.close();
      }
      if (copy.size !== source.size) throw new Error('The saved copy is incomplete');
    } catch (error) {
      // Never leave a partial file that looks like a backup.
      if (copy.exists) copy.delete();
      throw error;
    }
    return true;
  },

  async pick() {
    // Any type: Android does not know the `.memento` extension, so a filter would hide backups.
    const result = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (result.canceled) return null;
    const [asset] = result.assets;
    folder().create({ intermediates: true, idempotent: true });
    const target = backupFile(PICKED_FILE);
    if (target.exists) target.delete();
    await new File(asset.uri).move(target);
    return { fileName: PICKED_FILE, displayName: asset.name };
  },

  async remove(name) {
    const file = backupFile(name);
    if (file.exists) file.delete();
  },
};

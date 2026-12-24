import { Directory, File } from 'expo-file-system';
import { defaultDatabaseDirectory, deleteDatabaseAsync } from 'expo-sqlite';

import { DATABASE_NAME } from '@/database/connection/expo-sql-database';
import type { DatabaseFiles } from '@/database/bootstrap/ports';

const SIDECAR_SUFFIXES = ['', '-wal', '-shm', '-journal'] as const;

/** expo-sqlite reports a plain path (verified in its Android/iOS sources); FileSystem needs a URI. */
export function databaseDirectoryUri(): string {
  const dir = String(defaultDatabaseDirectory);
  return dir.startsWith('file://') ? dir : `file://${dir}`;
}

/** A file in the database directory, by name. */
export const databaseDirectoryFile = (fileName: string) =>
  new File(databaseDirectoryUri(), fileName);

/**
 * Database file operations for the O-019 key-state flow. Verified on device by gate G3.
 * The name parameter exists for the on-device checks, which use their own file (O-017).
 */
export function createExpoDatabaseFiles(name: string): DatabaseFiles {
  return {
    async exists() {
      const file = databaseDirectoryFile(name);
      return file.exists && (file.size ?? 0) > 0;
    },

    async quarantine(stamp) {
      const moved: string[] = [];
      // Renames within the same directory: contents are not rewritten. Never delete.
      for (const suffix of SIDECAR_SUFFIXES) {
        const file = databaseDirectoryFile(`${name}${suffix}`);
        if (!file.exists) continue;
        const target = `${name}${suffix}.quarantine-${stamp}`;
        await file.move(databaseDirectoryFile(target));
        moved.push(target);
      }
      return moved;
    },
  };
}

/** The files quarantine made from database `name` (O-019). */
function quarantinedFiles(name: string): File[] {
  const dir = new Directory(databaseDirectoryUri());
  if (!dir.exists) return [];
  const prefixes = SIDECAR_SUFFIXES.map((suffix) => `${name}${suffix}.quarantine-`);
  return dir
    .list()
    .filter((item) => item instanceof File)
    .filter((file) => prefixes.some((prefix) => file.name.startsWith(prefix)));
}

export const hasQuarantinedFiles = async (name: string) => quarantinedFiles(name).length > 0;

/**
 * Deletes database `name`, its sidecars, and its quarantined copies: only for "Delete all data",
 * once the user has confirmed it (O-033). expo-sqlite refuses while a connection is open. It
 * would otherwise hand out that connection, to the deleted file, at the next open.
 */
export async function deleteDatabaseFiles(name: string): Promise<void> {
  if (databaseDirectoryFile(name).exists) await deleteDatabaseAsync(name);
  for (const suffix of SIDECAR_SUFFIXES) {
    const file = databaseDirectoryFile(`${name}${suffix}`);
    if (file.exists) file.delete();
  }
  for (const file of quarantinedFiles(name)) file.delete();
}

export const expoDatabaseFiles = createExpoDatabaseFiles(DATABASE_NAME);

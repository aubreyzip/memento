import { getRandomBytes } from 'expo-crypto';

import { deviceData } from '@/services/data/device-data';
import { expoDatabaseFiles } from '@/services/files/expo-database-files';
import { secureStoreKeyStore } from '@/services/security/secure-store-key-store';

import { openExpoDatabase } from '../connection/expo-sql-database';

import { startAfterDeletion } from './data-deletion';
import { openEncryptedDatabase, type DatabaseStartResult } from './open-encrypted-database';

/**
 * Production wiring of the encrypted startup (device modules). Tests use fakes instead.
 * Finishes "Delete all data" first, if the user asked for it (O-033).
 * OS backup exclusion (O-018) needs no runtime step on Android: it comes from the manifest
 * backup rules (plugins/with-no-os-backup, SDD §12.4).
 */
export function startDatabase(): Promise<DatabaseStartResult> {
  return startAfterDeletion(deviceData, () =>
    openEncryptedDatabase({
      files: expoDatabaseFiles,
      keyStore: secureStoreKeyStore,
      connect: () => openExpoDatabase(),
      randomBytes: getRandomBytes,
      now: () => new Date(),
    }),
  );
}

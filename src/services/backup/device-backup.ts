import { CryptoDigestAlgorithm, digest, getRandomBytes } from 'expo-crypto';

import { IN_MEMORY_DATABASE, openExpoDatabase } from '@/database/connection/expo-sql-database';
import type { BackupCrypto, BackupFiles } from '@/features/backup/ports';
import { expoAesGcm } from '@/services/media/expo-aes-gcm';
import { quickCryptoArgon2id } from '@/services/security/quick-crypto-argon2id';

import { expoBackupFiles } from './expo-backup-files';

export const deviceBackupCrypto: BackupCrypto = {
  argon2id: quickCryptoArgon2id,
  aes: expoAesGcm,
  sha256: async (bytes) =>
    new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes))),
  randomBytes: getRandomBytes,
};

/** Decrypted records are checked here before a restore; nothing of it reaches storage. */
export const openStagingDatabase = () => openExpoDatabase(IN_MEMORY_DATABASE);

/** Device wiring for backups: native cryptography, files, the share sheet, the folder picker. */
export const createDeviceBackupPorts = (): { crypto: BackupCrypto; files: BackupFiles } => ({
  crypto: deviceBackupCrypto,
  files: expoBackupFiles,
});

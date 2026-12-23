import {
  BACKUP_KEY_BYTES,
  BACKUP_SALT_BYTES,
  isAcceptableKdf,
  normalizePassphrase,
  type BackupKdf,
} from '@/domain/backup';

import type { Argon2id } from './ports';

/**
 * The 256-bit key of a backup, from its passphrase and the salt and settings in its header
 * (O-007). The passphrase is normalized (Unicode NFC) first: keyboards can send "ş" as one
 * character or as "s" plus a cedilla, and both must open the same backup. Nothing else is
 * changed, so spaces and letter case count.
 */
export async function deriveBackupKey(
  argon2id: Argon2id,
  passphrase: string,
  salt: Uint8Array,
  kdf: BackupKdf,
): Promise<Uint8Array> {
  if (!isAcceptableKdf(kdf)) throw new RangeError('Unsupported key derivation settings');
  if (salt.length !== BACKUP_SALT_BYTES) throw new RangeError('Unsupported salt length');
  const key = await argon2id({
    password: new TextEncoder().encode(normalizePassphrase(passphrase)),
    salt,
    memoryKiB: kdf.memoryKiB,
    passes: kdf.passes,
    parallelism: kdf.parallelism,
    tagBytes: BACKUP_KEY_BYTES,
  });
  if (key.length !== BACKUP_KEY_BYTES) throw new Error('Key derivation returned a wrong length');
  return key;
}

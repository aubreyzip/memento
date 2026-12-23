import { BACKUP_KDF } from '@/domain/backup';
import { deriveBackupKey } from '@/features/backup/backup-key';
import type { Argon2id } from '@/features/backup/ports';
import { bytesToHex } from '@/features/photos/media-cipher';

/**
 * Gate G10 (PHASE_0_REPORT §7, O-007): the device's Argon2id, alone and as backups use it.
 * The passphrase is synthetic.
 */

const fill = (length: number, value: number) => new Uint8Array(length).fill(value);

/** The Argon2id test vector of RFC 9106 §5.3. */
export const RFC_9106_VECTOR = {
  input: {
    password: fill(32, 1),
    salt: fill(16, 2),
    secret: fill(8, 3),
    associatedData: fill(12, 4),
    memoryKiB: 32,
    passes: 3,
    parallelism: 4,
    tagBytes: 32,
  },
  expected: '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
};

/**
 * A backup key with fixed settings, so that raising `BACKUP_KDF` does not change it. The value
 * was computed with Node (OpenSSL) and with hash-wasm, which agree. The Turkish letters show that
 * the device encodes and normalizes text the same way.
 */
export const BACKUP_KEY_VECTOR = {
  passphrase: 'Gizli geçiş cümlesi 1',
  salt: Uint8Array.from({ length: 16 }, (_, i) => i),
  kdf: { algorithm: 'argon2id', memoryKiB: 64 * 1024, passes: 3, parallelism: 4 },
  expected: '49c6ccf04aa1b41d1592bab3dce8996140ac1b96694600aa23662bc70372e99f',
} as const;

/** Longer than this for one key would make a backup feel broken. */
export const G10_MAX_MS = 5_000;

type Check = (id: string, gate: string, task: () => Promise<string | void>) => Promise<boolean>;

function expectThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export async function runBackupChecks(check: Check, argon2id: Argon2id): Promise<void> {
  await check('backup-argon2id-rfc9106', 'G10', async () => {
    const tag = bytesToHex(await argon2id(RFC_9106_VECTOR.input));
    expectThat(tag === RFC_9106_VECTOR.expected, `differs from RFC 9106: ${tag}`);
    return 'matches the RFC 9106 §5.3 vector';
  });

  await check('backup-key-vector', 'G10', async () => {
    const { passphrase, salt, kdf, expected } = BACKUP_KEY_VECTOR;
    for (const form of ['NFC', 'NFD'] as const) {
      const key = await deriveBackupKey(argon2id, passphrase.normalize(form), salt, kdf);
      expectThat(bytesToHex(key) === expected, `differs from Node for the ${form} passphrase`);
    }
    return 'matches Node and hash-wasm; both Unicode forms give the same key';
  });

  await check('backup-key-timing', 'G10', async () => {
    const started = Date.now();
    await deriveBackupKey(argon2id, 'synthetic timing passphrase', fill(16, 7), BACKUP_KDF);
    const ms = Date.now() - started;
    const text = `${BACKUP_KDF.memoryKiB / 1024} MiB, ${BACKUP_KDF.passes} passes: ${ms} ms`;
    expectThat(ms <= G10_MAX_MS, `too slow: ${text}`);
    return text;
  });
}

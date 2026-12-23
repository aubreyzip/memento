import { BACKUP_KDF, BACKUP_KDF_CEILING, isAcceptableKdf, type BackupKdf } from '@/domain/backup';
import { BACKUP_KEY_VECTOR, RFC_9106_VECTOR } from '@/features/device-checks/backup-checks';

import { deriveBackupKey } from '../backup-key';
import { nodeArgon2id } from '../testing/node-argon2id';

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const { passphrase, salt, kdf, expected } = BACKUP_KEY_VECTOR;
/** Cheap settings, for tests about anything but the settings. */
const quick: BackupKdf = { algorithm: 'argon2id', memoryKiB: 32, passes: 1, parallelism: 4 };

describe('backup key derivation (O-007, G10)', () => {
  it('the test implementation matches RFC 9106', async () => {
    expect(hex(await nodeArgon2id(RFC_9106_VECTOR.input))).toBe(RFC_9106_VECTOR.expected);
  });

  it('gives the known key for either Unicode form of the passphrase', async () => {
    expect(passphrase.normalize('NFD')).not.toBe(passphrase.normalize('NFC'));
    for (const form of ['NFC', 'NFD']) {
      const key = await deriveBackupKey(nodeArgon2id, passphrase.normalize(form), salt, kdf);
      expect(hex(key)).toBe(expected);
    }
  });

  it('depends on the exact passphrase, the salt, and the settings', async () => {
    const otherSalt = new Uint8Array(16).fill(9);
    const keys = await Promise.all([
      deriveBackupKey(nodeArgon2id, 'synthetic pass', salt, quick),
      deriveBackupKey(nodeArgon2id, 'Synthetic pass', salt, quick),
      deriveBackupKey(nodeArgon2id, 'synthetic pass ', salt, quick),
      deriveBackupKey(nodeArgon2id, 'synthetic pass', otherSalt, quick),
      deriveBackupKey(nodeArgon2id, 'synthetic pass', salt, { ...quick, passes: 2 }),
    ]);
    expect(new Set(keys.map(hex)).size).toBe(keys.length);
    expect(keys.every((key) => key.length === 32)).toBe(true);
  });

  it('accepts its own settings, which meet RFC 9106 §4', () => {
    expect(isAcceptableKdf(BACKUP_KDF)).toBe(true);
    expect(BACKUP_KDF.memoryKiB).toBeGreaterThanOrEqual(64 * 1024);
    expect(BACKUP_KDF.passes).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ['too much memory', { memoryKiB: BACKUP_KDF_CEILING.memoryKiB + 1 }],
    ['too many passes', { passes: BACKUP_KDF_CEILING.passes + 1 }],
    ['too many lanes', { parallelism: BACKUP_KDF_CEILING.parallelism + 1 }],
    ['too little memory for the lanes', { memoryKiB: 31 }],
    ['no passes', { passes: 0 }],
    ['a fraction', { passes: 1.5 }],
    ['not a number', { memoryKiB: NaN }],
    ['another algorithm', { algorithm: 'argon2d' }],
  ])('refuses a header with %s without deriving anything', async (_name, change) => {
    const argon2id = jest.fn();
    await expect(
      deriveBackupKey(argon2id, 'synthetic', salt, { ...quick, ...change } as BackupKdf),
    ).rejects.toThrow(RangeError);
    expect(argon2id).not.toHaveBeenCalled();
  });

  it('refuses a wrong salt or key length', async () => {
    await expect(
      deriveBackupKey(nodeArgon2id, 'synthetic', new Uint8Array(8), quick),
    ).rejects.toThrow(RangeError);
    await expect(
      deriveBackupKey(async () => new Uint8Array(16), 'synthetic', salt, quick),
    ).rejects.toThrow('wrong length');
  });
});

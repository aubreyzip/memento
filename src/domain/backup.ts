/**
 * How the key of a backup is derived from its passphrase (O-007), defined once (O-056). Every
 * backup header stores the values it was made with, so they can be raised here later without
 * breaking older backups. Memory 64 MiB, 3 passes, 4 lanes: the second recommended option of
 * RFC 9106 §4, meant for devices with limited memory.
 */
export const BACKUP_KDF = {
  algorithm: 'argon2id',
  memoryKiB: 64 * 1024,
  passes: 3,
  parallelism: 4,
} as const satisfies BackupKdf;

export const BACKUP_SALT_BYTES = 16;
export const BACKUP_KEY_BYTES = 32;

/**
 * The most a backup file may ask for. A header is untrusted input: without a ceiling, a damaged
 * or crafted file could use up the phone's memory before anything is authenticated.
 */
export const BACKUP_KDF_CEILING = { memoryKiB: 256 * 1024, passes: 10, parallelism: 16 } as const;

export type BackupKdf = {
  algorithm: 'argon2id';
  memoryKiB: number;
  passes: number;
  parallelism: number;
};

/** Whether `kdf`, as read from a backup header, is well formed and within the ceiling. */
export function isAcceptableKdf(kdf: BackupKdf): boolean {
  const within = (value: number, min: number, max: number) =>
    Number.isInteger(value) && value >= min && value <= max;
  return (
    kdf.algorithm === 'argon2id' &&
    within(kdf.passes, 1, BACKUP_KDF_CEILING.passes) &&
    within(kdf.parallelism, 1, BACKUP_KDF_CEILING.parallelism) &&
    // RFC 9106 §3.1: at least 8 KiB for each lane.
    within(kdf.memoryKiB, 8 * kdf.parallelism, BACKUP_KDF_CEILING.memoryKiB)
  );
}

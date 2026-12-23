import { DomainError } from './errors';
import { codePoints } from './limits';
import type { SettingKey } from './settings';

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

/** The container layout version written to every backup (FR-102); see `backup-format.ts`. */
export const BACKUP_FORMAT_VERSION = 1;

/**
 * The most a reader accepts, so that a damaged or crafted file cannot use up memory. Creating a
 * backup reads it back within the same limits, so Memento never hands out one it could not open.
 */
export const BACKUP_LIMITS = {
  headerBytes: 4 * 1024,
  manifestBytes: 32 * 1024 * 1024,
  memberBytes: 128 * 1024 * 1024,
} as const;

/** Shortest accepted backup password, in Unicode code points (O-028). */
export const BACKUP_PASSPHRASE_MIN = 10;

/** Settings that make sense on another phone (DATABASE_DESIGN §9). Never keys or device state. */
export const BACKUP_SETTING_KEYS = [
  'appearance',
  'language',
  'defaultCurrency',
  'reminderContent',
] as const satisfies readonly SettingKey[];

export const BACKUP_FILE = {
  extension: 'memento',
  mimeType: 'application/octet-stream',
} as const;

/** What a backup file holds: everything, or one collection with what it needs (FR-100, FR-101). */
export const BACKUP_SCOPES = ['full', 'collection'] as const;
export type BackupScope = (typeof BACKUP_SCOPES)[number];

/**
 * `Memento-2026-12-23-1430.memento`, or `Memento-collection-…` for one collection, in the
 * phone's local time. Never the collection's name: file names are not encrypted.
 */
export function backupFileName(now: Date, scope: BackupScope = 'full'): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const time = `${two(now.getHours())}${two(now.getMinutes())}`;
  return `Memento-${scope === 'collection' ? 'collection-' : ''}${day}-${time}.${BACKUP_FILE.extension}`;
}

/** Unicode NFC, so the same text typed on different keyboards is the same password. */
export const normalizePassphrase = (passphrase: string) => passphrase.normalize('NFC');

/** Checks a new backup password and its repetition (O-028). */
export function validateNewPassphrase(passphrase: string, repeated: string): void {
  if (codePoints(normalizePassphrase(passphrase)) < BACKUP_PASSPHRASE_MIN) {
    throw new DomainError('passphrase-too-short', { min: BACKUP_PASSPHRASE_MIN });
  }
  if (normalizePassphrase(passphrase) !== normalizePassphrase(repeated)) {
    throw new DomainError('passphrase-mismatch');
  }
}

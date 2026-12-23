import type { AesGcm } from '@/features/photos/media-cipher';

export type Argon2idInput = {
  password: Uint8Array;
  salt: Uint8Array;
  memoryKiB: number;
  passes: number;
  parallelism: number;
  tagBytes: number;
  /** Not used by backups; the RFC 9106 test vector has both. */
  secret?: Uint8Array;
  associatedData?: Uint8Array;
};

/**
 * Argon2id version 1.3 (RFC 9106). On device this is `react-native-quick-crypto` (O-007, gate
 * G10); tests use Node's implementation.
 */
export type Argon2id = (input: Argon2idInput) => Promise<Uint8Array>;

/** SHA-256 of `bytes`. */
export type Sha256 = (bytes: Uint8Array) => Promise<Uint8Array>;

/** The vetted primitives a backup is built from (O-007). Nothing here is implemented by Memento. */
export type BackupCrypto = {
  argon2id: Argon2id;
  aes: AesGcm;
  sha256: Sha256;
  randomBytes: (count: number) => Uint8Array;
};

/** Where a backup is written, in order. */
export interface BackupSink {
  write(bytes: Uint8Array): Promise<void>;
}

/** A backup file being read. */
export interface BackupSource {
  readonly size: number;
  /** Exactly `length` bytes from `offset`; rejects when the file is shorter. */
  read(offset: number, length: number): Promise<Uint8Array>;
}

type Closable = { close(): void };

/** A backup the user chose, copied into the temporary folder. */
export type PickedBackup = {
  /** Generated name of the copy. */
  fileName: string;
  /** The name the user knows; shown, never used as a path. */
  displayName: string;
};

/**
 * Finished backups wait in one app-private temporary folder until the user has put them
 * somewhere, and backups to restore are copied there first. They are always encrypted; no
 * plaintext is written (SDD §9).
 */
export interface BackupFiles {
  create(name: string): BackupSink & Closable;
  open(name: string): BackupSource & Closable;
  /** Deletes every backup in the temporary folder. */
  purge(): Promise<void>;
  /** Opens the system share sheet. Android does not report whether the file was sent. */
  share(name: string): Promise<void>;
  /** Copies the file to a folder the user picks; false when they cancel. */
  saveToFolder(name: string): Promise<boolean>;
  /** Lets the user choose one file and copies it here; null when they cancel. */
  pick(): Promise<PickedBackup | null>;
  /** Deletes one file from the temporary folder if it exists. */
  remove(name: string): Promise<void>;
}

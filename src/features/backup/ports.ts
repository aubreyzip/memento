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

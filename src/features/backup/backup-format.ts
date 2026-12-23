import {
  BACKUP_FORMAT_VERSION,
  BACKUP_KDF,
  BACKUP_LIMITS,
  BACKUP_SALT_BYTES,
  BACKUP_SCOPES,
  isAcceptableKdf,
  type BackupKdf,
  type BackupScope,
} from '@/domain/backup';
import {
  ascii,
  bytesToHex,
  concatBytes,
  hexToBytes,
  IV_LENGTH,
  TAG_LENGTH,
} from '@/features/photos/media-cipher';

import { deriveBackupKey } from './backup-key';
import type { BackupCrypto, BackupSink, BackupSource } from './ports';

/**
 * The `.memento` container, format version 1 (O-007, SDD §10):
 *
 *   "MMBK" | header length (uint32) | header (JSON)
 *   member 1 | member 2 | …
 *   manifest | manifest length (uint32)
 *
 * The header is the only readable part: the format version and what is needed to derive the key
 * (algorithm, settings, salt). Every member and the manifest is its own AES-256-GCM blob,
 * `IV (12) | ciphertext | tag (16)`, whose additional data binds it to the format version and
 * its path. The manifest lists each member's place, size, and SHA-256, so what a file holds and
 * where its parts begin is not visible without the password. It comes last so that a backup can
 * be written in one pass without holding the photos in memory. Integers are big-endian.
 *
 * The key belongs to this one file (random salt), so blobs of two backups cannot be mixed.
 */
const MAGIC = ascii('MMBK');
const LENGTH_BYTES = 4;
const MANIFEST_PATH = 'manifest.json';
/** Generated names only: no `..`, no absolute paths, nothing to traverse. */
const MEMBER_PATH = /^(?:records|media)\/[0-9a-z-]+(?:\.[a-z]+){1,2}$/;

/** What the manifest says about the backup besides its members. */
export type BackupInfo = {
  scope: BackupScope;
  appVersion: string;
  /** `PRAGMA user_version` of the exporting database; not the format version. */
  schemaVersion: number;
  /** UTC ISO-8601. */
  createdAt: string;
  /** Rows in each records member, by member name (`entries`, `tags`, …). */
  counts: Readonly<Record<string, number>>;
};

export type BackupMember = { path: string; offset: number; length: number; sha256: string };
export type BackupManifest = BackupInfo & { formatVersion: number; members: BackupMember[] };

export type BackupProblem =
  /** Not a Memento backup, or cut off before its header ends. */
  | 'not-a-backup'
  /** Made by a newer Memento, or with settings this one refuses (FR-108). */
  | 'unsupported'
  /** The manifest does not open. A wrong password and a changed file look the same. */
  | 'wrong-passphrase-or-damaged'
  /** The password is right, but a part is missing or was changed. */
  | 'damaged'
  /** A readable backup of the other kind, chosen where this kind cannot be used. */
  | 'is-full-backup'
  | 'is-collection';

/** `message` never contains backup content. */
export class BackupFormatError extends Error {
  constructor(readonly problem: BackupProblem) {
    super(`Backup cannot be read: ${problem}`);
    this.name = 'BackupFormatError';
  }
}

const aad = (path: string) => ascii(`memento-backup-v${BACKUP_FORMAT_VERSION}|${path}`);

function uint32(value: number): Uint8Array {
  const bytes = new Uint8Array(LENGTH_BYTES);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

const readUint32 = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);

export const encodeJson = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
export const decodeJson = (bytes: Uint8Array): unknown =>
  JSON.parse(new TextDecoder().decode(bytes));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export type BackupWriter = {
  add(path: string, plaintext: Uint8Array): Promise<void>;
  /** Writes the manifest, which completes the file. */
  finish(info: BackupInfo): Promise<void>;
};

/** Starts a backup: derives a key with a new salt and writes the header. */
export async function writeBackup(
  crypto: BackupCrypto,
  sink: BackupSink,
  passphrase: string,
  kdf: BackupKdf = BACKUP_KDF,
): Promise<BackupWriter> {
  const salt = crypto.randomBytes(BACKUP_SALT_BYTES);
  const key = await deriveBackupKey(crypto.argon2id, passphrase, salt, kdf);
  const members: BackupMember[] = [];
  let offset = 0;

  const write = async (bytes: Uint8Array) => {
    await sink.write(bytes);
    offset += bytes.length;
  };
  const seal = async (path: string, plaintext: Uint8Array) => {
    const { iv, sealed } = await crypto.aes.encrypt(key, plaintext, aad(path));
    if (iv.length !== IV_LENGTH) throw new Error('Unexpected IV length');
    return concatBytes(iv, sealed);
  };

  const header = encodeJson({ formatVersion: BACKUP_FORMAT_VERSION, kdf, salt: bytesToHex(salt) });
  await write(concatBytes(MAGIC, uint32(header.length), header));

  return {
    async add(path, plaintext) {
      if (!MEMBER_PATH.test(path) || members.some((member) => member.path === path)) {
        throw new Error('Invalid or repeated backup member path');
      }
      const sha256 = bytesToHex(await crypto.sha256(plaintext));
      const blob = await seal(path, plaintext);
      members.push({ path, offset, length: blob.length, sha256 });
      await write(blob);
    },
    async finish(info) {
      const manifest: BackupManifest = { formatVersion: BACKUP_FORMAT_VERSION, ...info, members };
      const blob = await seal(MANIFEST_PATH, encodeJson(manifest));
      await write(concatBytes(blob, uint32(blob.length)));
      key.fill(0);
    },
  };
}

export type OpenBackup = {
  manifest: BackupManifest;
  /** A member's content, authenticated and checked against its hash in the manifest. */
  read(path: string): Promise<Uint8Array>;
};

/** Reads the part of the file that needs no password. */
async function readHeader(source: BackupSource) {
  const start = MAGIC.length + LENGTH_BYTES;
  if (source.size < start) throw new BackupFormatError('not-a-backup');
  const prefix = await source.read(0, start);
  if (!MAGIC.every((byte, i) => prefix[i] === byte)) throw new BackupFormatError('not-a-backup');
  const length = readUint32(prefix.subarray(MAGIC.length));
  if (length > BACKUP_LIMITS.headerBytes || start + length > source.size) {
    throw new BackupFormatError('not-a-backup');
  }
  let header: unknown;
  try {
    header = decodeJson(await source.read(start, length));
  } catch {
    throw new BackupFormatError('not-a-backup');
  }
  if (!isRecord(header) || !isCount(header.formatVersion)) {
    throw new BackupFormatError('not-a-backup');
  }
  const { formatVersion, kdf, salt } = header;
  if (
    formatVersion !== BACKUP_FORMAT_VERSION ||
    !isRecord(kdf) ||
    !isAcceptableKdf(kdf as BackupKdf) ||
    typeof salt !== 'string' ||
    !/^[0-9a-f]+$/.test(salt) ||
    salt.length !== BACKUP_SALT_BYTES * 2
  ) {
    throw new BackupFormatError('unsupported');
  }
  return { kdf: kdf as BackupKdf, salt: hexToBytes(salt), end: start + length };
}

/** Checks a decrypted manifest: known shape, and members that fill the file without gaps. */
function parseManifest(value: unknown, start: number, end: number): BackupManifest {
  const damaged = () => new BackupFormatError('damaged');
  if (!isRecord(value) || !isRecord(value.counts) || !Array.isArray(value.members)) throw damaged();
  if (
    value.formatVersion !== BACKUP_FORMAT_VERSION ||
    !(BACKUP_SCOPES as readonly unknown[]).includes(value.scope)
  ) {
    throw new BackupFormatError('unsupported');
  }
  if (
    typeof value.appVersion !== 'string' ||
    typeof value.createdAt !== 'string' ||
    Number.isNaN(Date.parse(value.createdAt)) ||
    !isCount(value.schemaVersion) ||
    !Object.values(value.counts).every(isCount)
  ) {
    throw damaged();
  }
  const paths = new Set<string>();
  let next = start;
  for (const member of value.members as unknown[]) {
    if (
      !isRecord(member) ||
      typeof member.path !== 'string' ||
      !MEMBER_PATH.test(member.path) ||
      paths.has(member.path) ||
      member.offset !== next ||
      !isCount(member.length) ||
      member.length < IV_LENGTH + TAG_LENGTH ||
      member.length > BACKUP_LIMITS.memberBytes ||
      typeof member.sha256 !== 'string'
    ) {
      throw damaged();
    }
    paths.add(member.path);
    next += member.length;
  }
  if (next !== end) throw damaged();
  return value as BackupManifest;
}

/** Rejects with `BackupFormatError` when this is no backup, or one this app cannot read. */
export async function checkBackupHeader(source: BackupSource): Promise<void> {
  await readHeader(source);
}

/** Opens a backup with its password. Rejects with `BackupFormatError` when it cannot be read. */
export async function openBackup(
  crypto: Pick<BackupCrypto, 'argon2id' | 'aes' | 'sha256'>,
  source: BackupSource,
  passphrase: string,
): Promise<OpenBackup> {
  const header = await readHeader(source);
  const footer = source.size - LENGTH_BYTES;
  if (footer < header.end) throw new BackupFormatError('damaged');
  const manifestLength = readUint32(await source.read(footer, LENGTH_BYTES));
  const manifestStart = footer - manifestLength;
  if (
    manifestLength < IV_LENGTH + TAG_LENGTH ||
    manifestLength > BACKUP_LIMITS.manifestBytes ||
    manifestStart < header.end
  ) {
    throw new BackupFormatError('damaged');
  }

  const key = await deriveBackupKey(crypto.argon2id, passphrase, header.salt, header.kdf);
  const unseal = async (path: string, offset: number, length: number, problem: BackupProblem) => {
    const blob = await source.read(offset, length);
    try {
      return await crypto.aes.decrypt(
        key,
        blob.subarray(0, IV_LENGTH),
        blob.subarray(IV_LENGTH),
        aad(path),
      );
    } catch {
      throw new BackupFormatError(problem);
    }
  };

  const manifestBytes = await unseal(
    MANIFEST_PATH,
    manifestStart,
    manifestLength,
    'wrong-passphrase-or-damaged',
  );
  let json: unknown;
  try {
    json = decodeJson(manifestBytes);
  } catch {
    throw new BackupFormatError('damaged');
  }
  const manifest = parseManifest(json, header.end, manifestStart);
  const byPath = new Map(manifest.members.map((member) => [member.path, member]));

  return {
    manifest,
    async read(path) {
      const member = byPath.get(path);
      if (!member) throw new BackupFormatError('damaged');
      const bytes = await unseal(path, member.offset, member.length, 'damaged');
      if (bytesToHex(await crypto.sha256(bytes)) !== member.sha256) {
        throw new BackupFormatError('damaged');
      }
      return bytes;
    },
  };
}

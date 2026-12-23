import type { BackupKdf } from '@/domain/backup';
import { BACKUP_FILE_VECTOR, BACKUP_KEY_VECTOR } from '@/features/device-checks/backup-checks';
import { ascii } from '@/features/photos/media-cipher';

import {
  decodeJson,
  openBackup,
  writeBackup,
  type BackupInfo,
  type BackupProblem,
} from '../backup-format';
import { memorySource, nodeBackupCrypto } from '../testing/fake-backup';

const PASS = 'synthetic passphrase';
const quick: BackupKdf = { algorithm: 'argon2id', memoryKiB: 32, passes: 1, parallelism: 4 };
const PHOTO = 'media/00000000-0000-4000-8000-0000000000b1.bin';
const RECORDS = 'records/entries.json';
const info: BackupInfo = {
  scope: 'full',
  appVersion: '1.0.0',
  schemaVersion: 6,
  createdAt: '2026-12-23T12:00:00.000Z',
  counts: { entries: 1 },
};

async function build(changes: Partial<BackupInfo> = {}) {
  const parts: Uint8Array[] = [];
  const sink = { write: async (bytes: Uint8Array) => void parts.push(bytes) };
  const writer = await writeBackup(nodeBackupCrypto, sink, PASS, quick);
  await writer.add(PHOTO, ascii('SYNTHETIC-PHOTO'));
  await writer.add(RECORDS, ascii('["SYNTHETIC-TITLE"]'));
  await writer.finish({ ...info, ...changes });
  return new Uint8Array(Buffer.concat(parts));
}

const open = (bytes: Uint8Array, passphrase = PASS) =>
  openBackup(nodeBackupCrypto, memorySource(bytes), passphrase);

async function problemOf(task: () => Promise<unknown>): Promise<BackupProblem | 'none' | 'other'> {
  try {
    await task();
    return 'none';
  } catch (error) {
    return (error as { problem?: BackupProblem }).problem ?? 'other';
  }
}

/** Opens the file and reads everything, as a restore does. */
const readAll = async (bytes: Uint8Array) => {
  const backup = await open(bytes);
  for (const { path } of backup.manifest.members) await backup.read(path);
};

const headerEnd = (bytes: Uint8Array) => 8 + Buffer.from(bytes).readUInt32BE(4);

/** The same file with its header changed. */
function withHeader(bytes: Uint8Array, change: (header: Record<string, unknown>) => void) {
  const end = headerEnd(bytes);
  const header = JSON.parse(Buffer.from(bytes.subarray(8, end)).toString());
  change(header);
  const text = Buffer.from(JSON.stringify(header));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(text.length);
  return new Uint8Array(Buffer.concat([bytes.subarray(0, 4), length, text, bytes.subarray(end)]));
}

describe('backup container (O-007, FR-102, FR-103, FR-108)', () => {
  it('round-trips its members and manifest', async () => {
    const backup = await open(await build());
    expect(backup.manifest).toMatchObject({ ...info, formatVersion: 1 });
    expect(backup.manifest.members.map(({ path }) => path)).toEqual([PHOTO, RECORDS]);
    expect(await backup.read(PHOTO)).toEqual(ascii('SYNTHETIC-PHOTO'));
    expect(decodeJson(await backup.read(RECORDS))).toEqual(['SYNTHETIC-TITLE']);
  });

  it('still opens the fixed version 1 file', async () => {
    const bytes = new Uint8Array(Buffer.from(BACKUP_FILE_VECTOR.file, 'base64'));
    const backup = await open(bytes, BACKUP_KEY_VECTOR.passphrase);
    const { entries } = BACKUP_FILE_VECTOR;
    expect(decodeJson(await backup.read(entries.path))).toEqual(entries.content);
  });

  it('shows only the version and key settings, and never repeats a salt', async () => {
    const [first, second] = [await build(), await build()];
    const text = Buffer.from(first).toString('latin1');
    for (const secret of ['SYNTHETIC', 'entries', 'media', 'manifest', PASS, '1.0.0', '2026-12']) {
      expect(text).not.toContain(secret);
    }
    const header = (bytes: Uint8Array) =>
      JSON.parse(Buffer.from(bytes.subarray(8, headerEnd(bytes))).toString());
    expect(Object.keys(header(first)).sort()).toEqual(['formatVersion', 'kdf', 'salt']);
    expect(header(first).salt).not.toBe(header(second).salt);
  });

  it('refuses a wrong password', async () => {
    const bytes = await build();
    expect(await problemOf(() => open(bytes, `${PASS} `))).toBe('wrong-passphrase-or-damaged');
  });

  it('detects a change to any byte, and a cut at any point (T-025)', async () => {
    const bytes = await build();
    for (let i = 0; i < bytes.length; i++) {
      const altered = bytes.slice();
      altered[i] ^= 0x01;
      expect(['none', 'other']).not.toContain(await problemOf(() => readAll(altered)));
    }
    for (let length = 0; length < bytes.length; length += 7) {
      expect(['none', 'other']).not.toContain(
        await problemOf(() => readAll(bytes.slice(0, length))),
      );
    }
    const longer = new Uint8Array(Buffer.concat([bytes, Buffer.from('x')]));
    expect(await problemOf(() => readAll(longer))).not.toBe('none');
  });

  it('refuses newer versions and unreasonable key settings before deriving a key (T-026)', async () => {
    const bytes = await build();
    const argon2id = jest.fn();
    const changes: ((header: Record<string, unknown>) => void)[] = [
      (header) => (header.formatVersion = 2),
      (header) => (header.kdf = { ...quick, memoryKiB: 4 * 1024 * 1024 }),
      (header) => (header.kdf = { ...quick, algorithm: 'other' }),
      (header) => (header.kdf = null),
      (header) => (header.salt = 'zz'),
    ];
    for (const change of changes) {
      const source = memorySource(withHeader(bytes, change));
      expect(
        await problemOf(() => openBackup({ ...nodeBackupCrypto, argon2id }, source, PASS)),
      ).toBe('unsupported');
    }
    expect(argon2id).not.toHaveBeenCalled();
    expect(await problemOf(async () => open(ascii('PK not a backup at all')))).toBe('not-a-backup');
  });

  it('refuses a scope it does not know', async () => {
    const bytes = await build({ scope: 'other' as 'full' });
    expect(await problemOf(() => open(bytes))).toBe('unsupported');
  });

  it('refuses unsafe and repeated member paths when writing', async () => {
    const writer = await writeBackup(nodeBackupCrypto, { write: async () => {} }, PASS, quick);
    await writer.add(RECORDS, ascii('[]'));
    for (const path of [RECORDS, '../x.json', 'media/../x.bin', '/media/x.bin', 'media\\x.bin']) {
      await expect(writer.add(path, ascii('x'))).rejects.toThrow('member path');
    }
  });
});

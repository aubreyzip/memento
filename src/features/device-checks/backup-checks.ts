import { BACKUP_KDF } from '@/domain/backup';
import { deriveBackupKey } from '@/features/backup/backup-key';
import { decodeJson, encodeJson, openBackup, writeBackup } from '@/features/backup/backup-format';
import type { BackupCrypto, BackupFiles, BackupSource } from '@/features/backup/ports';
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

/**
 * A complete format version 1 backup made with Node (OpenSSL), base64. It must stay readable by
 * every later Memento: never regenerate it. Its password is `BACKUP_KEY_VECTOR.passphrase`.
 */
export const BACKUP_FILE_VECTOR = {
  file:
    'TU1CSwAAAIh7ImZvcm1hdFZlcnNpb24iOjEsImtkZiI6eyJhbGdvcml0aG0iOiJhcmdvbjJpZCIsIm1lbW9yeUtp' +
    'QiI6MTAyNCwicGFzc2VzIjoxLCJwYXJhbGxlbGlzbSI6MX0sInNhbHQiOiI1NTYwODI2YTg5NjU1ZTllMTRmMjY0' +
    'Y2NjMWU0NDFhYyJ9dzndGlezpmuAyrSYeco6ZSUGjNcQ39kI7cEtdg1v8YrBiJgeG45LfPdwm0X6Avlyg4rWkIdz' +
    '9ItT4nZYXhN60GhoebAkJ8MdOdJMYZnbhWtNF7ECMMFZAKmoyycSrDRVUprldI0XpdaZTH/Zw62n/vgeHNZuWpIx' +
    'xJxIVRcEkmW3okX6h8HooEpj+00qx9/4pRYkxNE16A3yEVy9bmeRiNC526AtqZEFo59YO4qWaGBq8HcVf0L/yGh1' +
    'zmdE4GeCCbC6tWdCiJbZ8qwcUSnMBE6wMPxFCAznB2Tfp6J88wtab/kLQKHvLrT/EWDP8DbJY7slXHxn5lOlhDHp' +
    '6SlaeA7FOdvX60s2M53J9UeOs0p66MZSnHbXD5Jcjx6yPVgI9Vo8Xame2ooCJN5t/KD1zAHmpqXxs8cGISrVj1Lz' +
    'iKw6iSQFPu0M4WZxYtc5JGQP7zr+8oOZ1QDHNanolgwiu0PK/yQwRzdNE47u6hjfDjt2cPmGbVLxIK0Zh9DPRqUp' +
    'rcaitoGOTfYL1agcPBoI1Cm1pRTQ0t/TQEu8hTx/M9wsL9RXLPGmKX8r14guFXx1Qu9bgG/vDrxXEkA+LXE4mZuq' +
    'aOVSr8/sAOAGaunVC+fi4zetvBmnyISzvWGMpYIO5wLWGK6Matqj2jwlgpx0wpEC51Kywh1TtHgkPL4ojJ8S9d4Q' +
    'jrnrVxKyB1vzhiQOw8w7D4doJga4ZMVxuqQrd/LFOfPnVaibrPtQ2y3C3jVGSQL9TuVwLOwAAAHT',
  photo: { path: 'media/00000000-0000-4000-8000-0000000000b1.bin', content: 'synthetic photo' },
  entries: { path: 'records/entries.json', content: [{ title: 'Şule için lamba' }] },
};

const CHECK_BACKUP_NAME = 'device-check.memento';
/** Larger than a stored photo, so the file is written and read in more than one step. */
const CHECK_MEMBER_BYTES = 3 * 1024 * 1024;

/** Longer than this for one key would make a backup feel broken. */
export const G10_MAX_MS = 5_000;

type Check = (id: string, gate: string, task: () => Promise<string | void>) => Promise<boolean>;

function expectThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function rejects(task: () => Promise<unknown>): Promise<boolean> {
  try {
    await task();
    return false;
  } catch {
    return true;
  }
}

const bytesSource = (bytes: Uint8Array): BackupSource => ({
  size: bytes.length,
  read: async (offset, length) => bytes.slice(offset, offset + length),
});

export async function runBackupChecks(
  check: Check,
  crypto: BackupCrypto,
  files: BackupFiles,
): Promise<void> {
  const { argon2id } = crypto;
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

  await check('backup-file-vector', 'G10', async () => {
    const { file, photo, entries } = BACKUP_FILE_VECTOR;
    const bytes = Uint8Array.from(atob(file), (ch) => ch.charCodeAt(0));
    const backup = await openBackup(crypto, bytesSource(bytes), BACKUP_KEY_VECTOR.passphrase);
    const content = String.fromCharCode(...(await backup.read(photo.path)));
    expectThat(content === photo.content, 'photo content differs');
    const rows = JSON.stringify(decodeJson(await backup.read(entries.path)));
    expectThat(rows === JSON.stringify(entries.content), 'records differ');
    return 'a backup made with Node opens here';
  });

  await check('backup-file-round-trip', 'G10', async () => {
    const passphrase = 'synthetic check passphrase';
    const path = 'records/check.json';
    const text = 'ş'.repeat(CHECK_MEMBER_BYTES / 2);
    const started = Date.now();
    try {
      const sink = files.create(CHECK_BACKUP_NAME);
      try {
        const writer = await writeBackup(crypto, sink, passphrase);
        await writer.add(path, encodeJson(text));
        await writer.finish({
          scope: 'full',
          appVersion: 'check',
          schemaVersion: 0,
          createdAt: new Date(started).toISOString(),
          counts: {},
        });
      } finally {
        sink.close();
      }
      const source = files.open(CHECK_BACKUP_NAME);
      try {
        const backup = await openBackup(crypto, source, passphrase);
        expectThat(decodeJson(await backup.read(path)) === text, 'content differs');
        expectThat(
          await rejects(() => openBackup(crypto, source, `${passphrase}!`)),
          'wrong password accepted',
        );
        return `${source.size} bytes written, read back, and refused to a wrong password in ${Date.now() - started} ms`;
      } finally {
        source.close();
      }
    } finally {
      await files.purge();
    }
  });
}

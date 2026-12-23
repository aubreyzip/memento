import type { Argon2id } from '@/features/backup/ports';
import { createFakeBackupPorts } from '@/features/backup/testing/fake-backup';
import { nodeArgon2id } from '@/features/backup/testing/node-argon2id';

import { G10_MAX_MS, runBackupChecks } from '../backup-checks';

async function run(argon2id: Argon2id) {
  const results: Record<string, boolean> = {};
  const { crypto, files } = createFakeBackupPorts();
  await runBackupChecks(
    async (id, _gate, task) => {
      results[id] = await task().then(
        () => true,
        () => false,
      );
      return results[id];
    },
    { ...crypto, argon2id },
    files,
  );
  // The checks leave no file behind, whether they pass or fail.
  expect(files.files.size).toBe(0);
  expect(files.openHandles).toBe(0);
  return results;
}

describe('backup checks (G10)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('pass with a correct Argon2id', async () => {
    expect(await run(nodeArgon2id)).toEqual({
      'backup-argon2id-rfc9106': true,
      'backup-key-vector': true,
      'backup-key-timing': true,
      'backup-file-vector': true,
      'backup-file-round-trip': true,
    });
  });

  it('fail when the native result is wrong or the library is missing', async () => {
    const wrong = await run(async (input) => new Uint8Array(input.tagBytes));
    expect(wrong).toMatchObject({ 'backup-argon2id-rfc9106': false, 'backup-key-vector': false });
    const missing = await run(() => Promise.reject(new Error('no native module')));
    expect(Object.values(missing)).toEqual([false, false, false, false, false]);
  });

  it('fail when one key takes too long', async () => {
    let now = 0;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const slow: Argon2id = (input) => {
      now += G10_MAX_MS + 1;
      return nodeArgon2id(input);
    };
    expect(await run(slow)).toMatchObject({ 'backup-key-timing': false });
  });
});

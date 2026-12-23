import { mediaPaths } from '@/domain/attachments';
import { MIGRATIONS } from '@/database/migrations';
import { fakeImageBytes } from '@/features/photos/testing/fake-media';
import { bytesToBase64 } from '@/features/photos/media-cipher';

import { openBackup, writeBackup, type BackupInfo } from '../backup-format';
import { RestoreCancelledError, type RestoreProgress } from '../restore-service';
import { memorySource, nodeBackupCrypto } from '../testing/fake-backup';
import {
  backupBytes,
  createSamplePhone,
  fillSamplePhone,
  SAMPLE_PASS,
  type SamplePhone,
} from '../testing/sample-phone';

/** Everything a restore must not change unless it completes. */
async function stateOf(phone: SamplePhone) {
  return {
    records: await phone.records.snapshot(),
    settings: await phone.db.all('SELECT * FROM app_settings'),
    rows: await phone.db.all('SELECT * FROM entry_attachments'),
    files: new Map(phone.media.store.files),
  };
}

describe('full restore (UC-15, FR-104, FR-105, FR-108)', () => {
  let oldPhone: SamplePhone;
  let phone: SamplePhone;
  let bytes: Uint8Array;

  beforeEach(async () => {
    oldPhone = await createSamplePhone();
    await fillSamplePhone(oldPhone, 'SYNTHETIC old');
    await oldPhone.settings.set('appearance', 'dark');
    bytes = await backupBytes(oldPhone);
    phone = await createSamplePhone();
    await fillSamplePhone(phone, 'SYNTHETIC new');
  });
  afterEach(() => {
    oldPhone.db.close();
    phone.db.close();
  });

  const pick = async (content = bytes) => {
    phone.files.picked = content;
    return (await phone.restore.pick())!;
  };
  const check = async (content = bytes) => phone.restore.check(await pick(content), SAMPLE_PASS);

  /** The backup with changed parts, sealed again with the right password. */
  async function rewritten(
    change: (path: string, content: Uint8Array) => Uint8Array | null,
    info: Partial<BackupInfo> = {},
  ) {
    const original = await openBackup(nodeBackupCrypto, memorySource(bytes), SAMPLE_PASS);
    const parts: Uint8Array[] = [];
    const sink = { write: async (part: Uint8Array) => void parts.push(part) };
    const kdf = { algorithm: 'argon2id', memoryKiB: 32, passes: 1, parallelism: 4 } as const;
    const writer = await writeBackup(nodeBackupCrypto, sink, SAMPLE_PASS, kdf);
    for (const { path } of original.manifest.members) {
      const content = change(path, await original.read(path));
      if (content) await writer.add(path, content);
    }
    const { scope, appVersion, schemaVersion, createdAt, counts } = original.manifest;
    await writer.finish({ scope, appVersion, schemaVersion, createdAt, counts, ...info });
    return new Uint8Array(Buffer.concat(parts));
  }

  it('shows what is in the backup without changing anything', async () => {
    const before = await stateOf(phone);
    const steps: RestoreProgress[] = [];
    const checked = await phone.restore.check(await pick(), SAMPLE_PASS, {
      onProgress: (step) => steps.push(step),
    });
    expect(checked.summary).toEqual({
      createdAt: '2026-12-23T10:00:00.000Z',
      collections: 1,
      entries: 2,
      photos: 2,
      collection: null,
    });
    expect(steps).toEqual([
      { step: 'opening' },
      { step: 'checking', done: 0, total: 2 },
      { step: 'checking', done: 1, total: 2 },
    ]);
    expect(await stateOf(phone)).toEqual(before);
    checked.close();
    checked.close();
    expect(phone.files.openHandles).toBe(0);
  });

  it('reproduces the records, settings, and photos on another phone (T-024)', async () => {
    const checked = await check();
    await phone.restore.apply(checked);
    checked.close();

    const withoutIds = ({ records }: Awaited<ReturnType<typeof phone.records.snapshot>>) => ({
      ...records,
      attachments: records.attachments.map((row) => ({ ...row, id: null })),
    });
    const restored = await phone.records.snapshot();
    expect(withoutIds(restored)).toEqual(withoutIds(await oldPhone.records.snapshot()));
    expect(await phone.settings.get('appearance')).toBe('dark');
    // The old phone's notification must be scheduled again by this one.
    expect(await phone.db.all('SELECT notification_id FROM reminders')).toEqual([
      { notification_id: null },
    ]);

    const entryId = String(restored.records.attachments[0].entry_id);
    const [first, second] = await phone.catalog.photos.list(entryId);
    const uri = (name: string, edge: number) =>
      `data:image/jpeg;base64,${bytesToBase64(fakeImageBytes(name, edge))}`;
    expect(await phone.catalog.photos.load(first, 'original')).toBe(
      uri('SYNTHETIC old-1.jpg', 2048),
    );
    expect(await phone.catalog.photos.load(second, 'thumbnail')).toBe(
      uri('SYNTHETIC old-2.jpg', 320),
    );
    // Only the restored photos remain, encrypted with this phone's key; no journal is left.
    expect(phone.media.store.files.size).toBe(4);
    for (const file of phone.media.store.files.values()) {
      expect(Buffer.from(file).includes('SYNTHETIC')).toBe(false);
    }
    expect(await phone.live.pendingFiles()).toEqual([]);
    // What was restored can be backed up again.
    expect(await phone.backup.createFull(SAMPLE_PASS)).toMatchObject({
      photos: 2,
      skippedPhotos: 0,
    });
  });

  it('restores on the phone the backup was made on, also twice', async () => {
    phone.files.picked = await backupBytes(phone);
    for (let i = 0; i < 2; i++) {
      const checked = await phone.restore.check((await phone.restore.pick())!, SAMPLE_PASS);
      await phone.restore.apply(checked);
      checked.close();
    }
    expect(phone.media.store.files.size).toBe(4);
    expect(await phone.backup.createFull(SAMPLE_PASS)).toMatchObject({
      collections: 1,
      entries: 2,
      photos: 2,
      skippedPhotos: 0,
    });
  });

  it('refuses a file that is no backup when it is chosen, and keeps no copy', async () => {
    phone.files.picked = new Uint8Array(500).fill(7);
    await expect(phone.restore.pick()).rejects.toMatchObject({ problem: 'not-a-backup' });
    expect(phone.files.files.size).toBe(0);
    phone.files.picked = null;
    expect(await phone.restore.pick()).toBeNull();
  });

  it('refuses a wrong password, a changed file, and a cut-off file (T-025)', async () => {
    const before = await stateOf(phone);
    await expect(phone.restore.check(await pick(), 'another passphrase')).rejects.toMatchObject({
      problem: 'wrong-passphrase-or-damaged',
    });
    const changed = bytes.slice();
    changed[300] ^= 1;
    await expect(check(changed)).rejects.toMatchObject({ problem: 'damaged' });
    await expect(check(bytes.slice(0, -50))).rejects.toMatchObject({ name: 'BackupFormatError' });
    expect(await stateOf(phone)).toEqual(before);
    expect(phone.files.openHandles).toBe(0);
  });

  it('refuses a backup from a newer app (T-026)', async () => {
    const newer = await rewritten((_, content) => content, {
      schemaVersion: MIGRATIONS.length + 1,
    });
    await expect(check(newer)).rejects.toMatchObject({ problem: 'unsupported' });
  });

  it('refuses a backup whose parts do not fit together', async () => {
    const isThumbnail = (path: string) => path.endsWith('.thumb.bin');
    const isOriginal = (path: string) => path.startsWith('media/') && !isThumbnail(path);
    const text = (value: string) => new TextEncoder().encode(value);
    const incomplete = [
      await rewritten((path, content) => (isThumbnail(path) ? null : content)),
      await rewritten((path, content) => (path === 'records/links.json' ? null : content)),
      await rewritten((path, content) => (path === 'records/links.json' ? text('[]') : content)),
      await rewritten((path, content) => (path === 'records/tags.json' ? text('{') : content)),
      // Another image under a photo's name.
      await rewritten((path, content) => (isOriginal(path) ? text('other') : content)),
    ];
    for (const content of incomplete) {
      await expect(check(content)).rejects.toMatchObject({ problem: 'damaged' });
    }
    expect(phone.files.openHandles).toBe(0);
  });

  it('keeps the previous data and photos when storage is full', async () => {
    const before = await stateOf(phone);
    const checked = await check();
    const write = phone.media.store.write.bind(phone.media.store);
    let writes = 0;
    jest.spyOn(phone.media.store, 'write').mockImplementation(async (path, content) => {
      if (++writes === 3) throw new Error('disk full');
      return write(path, content);
    });
    await expect(phone.restore.apply(checked)).rejects.toThrow('disk full');
    expect(await stateOf(phone)).toEqual(before);

    // The same checked backup can be tried again.
    await phone.restore.apply(checked);
    expect((await stateOf(phone)).files.size).toBe(4);
    checked.close();
  });

  it('keeps the previous data when the database cannot be replaced', async () => {
    const before = await stateOf(phone);
    const checked = await check();
    jest.spyOn(phone.live, 'replaceAll').mockRejectedValueOnce(new Error('locked'));
    await expect(phone.restore.apply(checked)).rejects.toThrow('locked');
    expect(await stateOf(phone)).toEqual(before);
  });

  it('can be stopped until the data is replaced', async () => {
    const before = await stateOf(phone);
    for (const step of ['opening', 'checking'] as const) {
      const controller = new AbortController();
      const options = {
        signal: controller.signal,
        onProgress: (progress: RestoreProgress) => progress.step === step && controller.abort(),
      };
      await expect(phone.restore.check(await pick(), SAMPLE_PASS, options)).rejects.toBeInstanceOf(
        RestoreCancelledError,
      );
    }
    expect(phone.files.openHandles).toBe(0);

    const checked = await check();
    const controller = new AbortController();
    await expect(
      phone.restore.apply(checked, {
        signal: controller.signal,
        onProgress: (progress) =>
          progress.step === 'photos' && progress.done === 1 && controller.abort(),
      }),
    ).rejects.toBeInstanceOf(RestoreCancelledError);
    expect(await stateOf(phone)).toEqual(before);
  });

  it.each(['before', 'after'] as const)(
    'recovers at the next start when the phone switches off just %s the data is replaced (T-027)',
    async (moment) => {
      const before = await stateOf(phone);
      const checked = await check();
      // The process ends here: nothing after this point runs, not even the clean-up.
      const replace = phone.live.replaceAll.bind(phone.live);
      const reached = new Promise<void>((resolve) => {
        jest.spyOn(phone.live, 'replaceAll').mockImplementation(async (records) => {
          if (moment === 'after') await replace(records);
          resolve();
          return new Promise<void>(() => {});
        });
      });
      void phone.restore.apply(checked);
      await reached;
      expect(phone.media.store.files.size).toBe(8);

      // A file that belongs to no row and no restore, such as those of a quarantined database.
      const foreign = 'media/of-a-quarantined-database.bin';
      phone.media.store.files.set(foreign, new Uint8Array(1));
      await phone.createRestore().cleanUp();
      expect(phone.media.store.files.delete(foreign)).toBe(true);

      const now = await stateOf(phone);
      if (moment === 'before') {
        expect(now).toEqual(before);
      } else {
        expect(now.records.records.entries).toEqual(
          (await oldPhone.records.snapshot()).records.entries,
        );
        const used = now.records.records.attachments.flatMap(({ id }) =>
          Object.values(mediaPaths(String(id))),
        );
        expect([...now.files.keys()].sort()).toEqual(used.sort());
      }
      expect(await phone.live.pendingFiles()).toEqual([]);
    },
  );

  it('finishes a clean-up that failed at the next start, also after another restore', async () => {
    const checked = await check();
    jest.spyOn(phone.media.store, 'remove').mockRejectedValue(new Error('busy'));
    await phone.restore.apply(checked);
    expect(phone.media.store.files.size).toBe(8);
    await phone.restore.apply(await check());
    expect(phone.media.store.files.size).toBe(12);
    jest.restoreAllMocks();
    await phone.createRestore().cleanUp();
    expect(phone.media.store.files.size).toBe(4);
  });
});

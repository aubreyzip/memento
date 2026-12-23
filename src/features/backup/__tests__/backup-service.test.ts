import { randomUUID } from 'node:crypto';

import { initializeSchema } from '@/database/initialize-schema';
import { MIGRATIONS } from '@/database/migrations';
import { openNodeSqlDatabase, type NodeSqlDatabase } from '@/database/testing/node-sql-database';
import { mediaPaths } from '@/domain/attachments';
import type { BackupKdf } from '@/domain/backup';
import { BUILT_IN_CATEGORIES, BUILT_IN_COLLECTION_TYPES } from '@/domain/catalog';
import { assignedTo, INBOX } from '@/domain/entry-placement';
import { createCatalogServices, type CatalogServices } from '@/features/catalog/catalog-services';
import { createFakeMediaPorts, fakeImageBytes } from '@/features/photos/testing/fake-media';
import { BACKUP_TABLES, SqliteBackupRepository } from '@/repositories/backup-repository';

import { decodeJson, openBackup } from '../backup-format';
import { BackupCancelledError, BackupService, type BackupProgress } from '../backup-service';
import { createFakeBackupPorts, memorySource, nodeBackupCrypto } from '../testing/fake-backup';

const NOW = '2026-12-23T10:00:00.000Z';
const PASS = 'synthetic passphrase';
const NAME = 'Memento-2026-12-23-1200.memento';
const NOTES = BUILT_IN_CATEGORIES.find((c) => c.key === 'GENERAL_NOTES')!.id;
const quick: BackupKdf = { algorithm: 'argon2id', memoryKiB: 32, passes: 1, parallelism: 4 };

describe('full backup (FR-100, UC-14, T-022)', () => {
  let db: NodeSqlDatabase;
  let media: ReturnType<typeof createFakeMediaPorts>;
  let ports: ReturnType<typeof createFakeBackupPorts>;
  let catalog: CatalogServices;
  let service: BackupService;

  beforeEach(async () => {
    db = openNodeSqlDatabase();
    await initializeSchema(db, { now: () => NOW });
    media = createFakeMediaPorts();
    ports = createFakeBackupPorts();
    catalog = createCatalogServices(
      db,
      { now: () => NOW, newId: randomUUID, timeZone: () => 'Europe/Istanbul' },
      media.ports,
    );
    service = new BackupService({
      records: new SqliteBackupRepository(db),
      media: media.ports,
      ...ports,
      appVersion: '1.0.0',
      now: () => new Date(2026, 11, 23, 12, 0),
      kdf: quick,
    });

    const type = await catalog.collectionTypes.create({ name: 'Synthetic type' });
    const collection = await catalog.collections.create({ typeId: type.id, name: 'Ev' });
    const assigned = await catalog.entries.create({
      placement: assignedTo(collection.id, NOTES),
      title: 'SYNTHETIC lamba',
      links: ['https://example.com/'],
      tags: ['Işık'],
    });
    await catalog.entries.create({ placement: INBOX, title: 'SYNTHETIC inbox' });
    await catalog.entries.setArchived(assigned.id, true);
    media.intake.queue({ uri: 'a.jpg', byteSize: 10 }, { uri: 'b.jpg', byteSize: 10 });
    await catalog.photos.addFromLibrary(assigned.id);
    await db.run(
      `INSERT INTO reminders (id, entry_id, kind, scheduled_at_utc, time_zone_id, notification_id,
         created_at, updated_at) VALUES (?, ?, 'AT', ?, 'Europe/Istanbul', 'os-id', ?, ?)`,
      [randomUUID(), assigned.id, '2027-01-01T09:00:00.000Z', NOW, NOW],
    );
  });
  afterEach(() => db.close());

  const photoRows = () =>
    db.all<{ id: string }>('SELECT id FROM entry_attachments ORDER BY sort_order');

  it('holds every record and both files of every photo', async () => {
    const steps: BackupProgress[] = [];
    const result = await service.createFull(PASS, { onProgress: (step) => steps.push(step) });

    const bytes = ports.files.files.get(NAME)!;
    expect(result).toEqual({
      fileName: NAME,
      sizeBytes: bytes.length,
      collections: 1,
      entries: 2,
      photos: 2,
      skippedPhotos: 0,
    });
    expect(steps).toEqual([
      { step: 'preparing' },
      { step: 'photos', done: 0, total: 2 },
      { step: 'photos', done: 1, total: 2 },
      { step: 'checking' },
    ]);

    const backup = await openBackup(nodeBackupCrypto, memorySource(bytes), PASS);
    expect(backup.manifest).toMatchObject({
      appVersion: '1.0.0',
      schemaVersion: MIGRATIONS.length,
    });
    for (const { member, table, columns } of BACKUP_TABLES) {
      const rows = await db.all(`SELECT ${columns.join(', ')} FROM ${table} ORDER BY rowid`);
      expect(decodeJson(await backup.read(`records/${member}.json`))).toEqual(rows);
      expect(backup.manifest.counts[member]).toBe(rows.length);
    }
    expect(backup.manifest.counts).toMatchObject({
      'collection-types': BUILT_IN_COLLECTION_TYPES.length + 1,
      links: 1,
      tags: 1,
      'entry-tags': 1,
      reminders: 1,
    });
    const [first] = await photoRows();
    expect(await backup.read(mediaPaths(first.id).original)).toEqual(fakeImageBytes('a.jpg', 2048));
    expect(await backup.read(mediaPaths(first.id).thumbnail)).toEqual(fakeImageBytes('a.jpg', 320));
  });

  it('holds no readable content and nothing that belongs to this phone', async () => {
    await service.createFull(PASS);
    const bytes = ports.files.files.get(NAME)!;
    expect(Buffer.from(bytes).includes('SYNTHETIC')).toBe(false);

    const backup = await openBackup(nodeBackupCrypto, memorySource(bytes), PASS);
    const keyHex = Buffer.from(media.key).toString('hex');
    for (const { path } of backup.manifest.members) {
      const content = Buffer.from(await backup.read(path));
      for (const local of ['os-id', 'MMD1', keyHex, media.key]) {
        expect(content.includes(local)).toBe(false);
      }
    }
  });

  it('leaves out photos that cannot be opened, says how many, and stays complete', async () => {
    const [first, second] = await photoRows();
    media.store.files.delete(mediaPaths(first.id).thumbnail);
    expect(await service.createFull(PASS)).toMatchObject({ photos: 1, skippedPhotos: 1 });

    const source = memorySource(ports.files.files.get(NAME)!);
    const backup = await openBackup(nodeBackupCrypto, source, PASS);
    const rows = decodeJson(await backup.read('records/attachments.json'));
    expect(rows).toEqual([expect.objectContaining({ id: second.id })]);
    const photos = backup.manifest.members.filter(({ path }) => path.startsWith('media/'));
    expect(photos).toHaveLength(2);

    media.store.files.get(mediaPaths(second.id).original)![40] ^= 1;
    expect(await service.createFull(PASS)).toMatchObject({ photos: 0, skippedPhotos: 2 });
  });

  it('leaves nothing behind when storage is full or the written file is damaged', async () => {
    ports.files.capacity = 500;
    await expect(service.createFull(PASS)).rejects.toThrow('disk full');
    expect(ports.files.files.size).toBe(0);

    ports.files.capacity = Infinity;
    ports.files.corrupt = (bytes) => {
      bytes[300] ^= 1;
    };
    await expect(service.createFull(PASS)).rejects.toMatchObject({ problem: 'damaged' });
    expect(ports.files.files.size).toBe(0);
    expect(ports.files.openHandles).toBe(0);
  });

  it('stops when cancelled, and the next export is not disturbed by the clean-up', async () => {
    const controller = new AbortController();
    const cancelled = service.createFull(PASS, {
      signal: controller.signal,
      onProgress: ({ step }) => step === 'photos' && controller.abort(),
    });
    const next = service.createFull(PASS);
    await expect(cancelled).rejects.toBeInstanceOf(BackupCancelledError);
    await expect(next).resolves.toMatchObject({ photos: 2 });
    expect([...ports.files.files.keys()]).toEqual([NAME]);
  });

  it('keeps only the latest backup in the temporary folder', async () => {
    ports.files.files.set('Memento-old.memento', new Uint8Array(1));
    await service.createFull(PASS);
    expect([...ports.files.files.keys()]).toEqual([NAME]);
    await service.purgeTemporary();
    expect(ports.files.files.size).toBe(0);
  });

  it('works for an empty app', async () => {
    await db.run('DELETE FROM entries');
    await db.run('DELETE FROM collections');
    expect(await service.createFull(PASS)).toMatchObject({ collections: 0, entries: 0, photos: 0 });
  });
});

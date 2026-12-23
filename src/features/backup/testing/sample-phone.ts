import { randomUUID } from 'node:crypto';

import type { ClosableSqlDatabase } from '@/database/connection/sql-database';
import { initializeSchema } from '@/database/initialize-schema';
import { openNodeSqlDatabase } from '@/database/testing/node-sql-database';
import type { BackupKdf } from '@/domain/backup';
import { BUILT_IN_CATEGORIES } from '@/domain/catalog';
import { assignedTo, INBOX } from '@/domain/entry-placement';
import { createCatalogServices } from '@/features/catalog/catalog-services';
import { createFakeMediaPorts } from '@/features/photos/testing/fake-media';
import { SqliteBackupRepository } from '@/repositories/backup-repository';
import { SqliteRestoreRepository } from '@/repositories/restore-repository';
import { SqliteSettingsRepository } from '@/repositories/sqlite-settings-repository';

import { BackupService } from '../backup-service';
import { RestoreService } from '../restore-service';

import { createFakeBackupPorts } from './fake-backup';

export const SAMPLE_PASS = 'synthetic passphrase';
const NOW = '2026-12-23T10:00:00.000Z';
const NOTES = BUILT_IN_CATEGORIES.find((c) => c.key === 'GENERAL_NOTES')!.id;
const QUICK_KDF: BackupKdf = { algorithm: 'argon2id', memoryKiB: 32, passes: 1, parallelism: 4 };

/** An empty in-memory database, as the staging database is on the device. */
export async function openMemoryDatabase(): Promise<ClosableSqlDatabase> {
  const db = openNodeSqlDatabase();
  return { ...db, close: async () => db.close() };
}

/** One synthetic phone: its own database, media key, and files. */
export async function createSamplePhone() {
  const db = openNodeSqlDatabase();
  await initializeSchema(db, { now: () => NOW });
  const media = createFakeMediaPorts();
  const ports = createFakeBackupPorts();
  const now = () => NOW;
  const live = new SqliteRestoreRepository(db, now);
  const createRestore = () =>
    new RestoreService({
      live,
      openStaging: openMemoryDatabase,
      media: media.ports,
      ...ports,
      newId: randomUUID,
      now,
    });
  const records = new SqliteBackupRepository(db);
  return {
    db,
    media,
    files: ports.files,
    live,
    records,
    settings: new SqliteSettingsRepository(db, now),
    catalog: createCatalogServices(
      db,
      { now, newId: randomUUID, timeZone: () => 'Europe/Istanbul' },
      media.ports,
    ),
    backup: new BackupService({
      records,
      media: media.ports,
      ...ports,
      appVersion: '1.0.0',
      now: () => new Date(NOW),
      kdf: QUICK_KDF,
    }),
    restore: createRestore(),
    /** The app started again: nothing in memory survives. */
    createRestore,
  };
}

export type SamplePhone = Awaited<ReturnType<typeof createSamplePhone>>;

/** One collection of a custom type, an entry with everything on it, and an Inbox entry. */
export async function fillSamplePhone(phone: SamplePhone, name: string) {
  const { catalog, db, media } = phone;
  const type = await catalog.collectionTypes.create({ name: `${name} type` });
  const collection = await catalog.collections.create({ typeId: type.id, name });
  const entry = await catalog.entries.create({
    placement: assignedTo(collection.id, NOTES),
    title: `${name} entry`,
    links: ['https://example.com/'],
    tags: ['Işık'],
  });
  await catalog.entries.create({ placement: INBOX, title: `${name} inbox` });
  media.intake.queue(
    { uri: `${name}-1.jpg`, byteSize: 10 },
    { uri: `${name}-2.jpg`, byteSize: 10 },
  );
  await catalog.photos.addFromLibrary(entry.id);
  await db.run(
    `INSERT INTO reminders (id, entry_id, kind, scheduled_at_utc, time_zone_id, notification_id,
       created_at, updated_at) VALUES (?, ?, 'AT', ?, 'Europe/Istanbul', 'os-id', ?, ?)`,
    [randomUUID(), entry.id, '2027-01-01T09:00:00.000Z', NOW, NOW],
  );
  return entry;
}

/** The bytes of an export of one collection. */
export async function collectionBytes(phone: SamplePhone, collectionId: string) {
  const { fileName } = await phone.backup.createCollection(collectionId, SAMPLE_PASS);
  return phone.files.files.get(fileName)!.slice();
}

/** The bytes of a backup of `phone`. */
export async function backupBytes(phone: SamplePhone): Promise<Uint8Array> {
  const { fileName } = await phone.backup.createFull(SAMPLE_PASS);
  return phone.files.files.get(fileName)!.slice();
}

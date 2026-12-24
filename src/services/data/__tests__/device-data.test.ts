import { deviceData } from '../device-data';

/** Files by path; a folder exists when something is in it. */
const mockFiles = new Set<string>();
const mockSecrets = new Set<string>();
const mockCalls: string[] = [];
let mockOpenConnection = false;

jest.mock('expo-file-system', () => {
  const join = (parts: (string | { uri: string })[]) =>
    parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    get name() {
      return this.uri.split('/').at(-1)!;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    create() {
      mockFiles.add(this.uri);
    }
    delete() {
      if (!mockFiles.delete(this.uri)) throw new Error(`No file ${this.uri}`);
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    private paths() {
      return [...mockFiles].filter((path) => path.startsWith(`${this.uri}/`));
    }
    get exists() {
      return this.paths().length > 0;
    }
    list() {
      return this.paths().map((path) => new File(path));
    }
    delete() {
      if (!this.exists) throw new Error(`No folder ${this.uri}`);
      this.paths().forEach((path) => mockFiles.delete(path));
    }
  }
  return { File, Directory, FileMode: {}, Paths: { document: 'doc', cache: 'cache' } };
});
jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: 'file://db',
  deleteDatabaseAsync: async (name: string) => {
    if (mockOpenConnection) throw new Error('database is open');
    if (!mockFiles.delete(`file://db/${name}`)) throw new Error('not found');
  },
}));
jest.mock('expo-secure-store', () => ({
  deleteItemAsync: async (name: string) => void mockSecrets.delete(name),
}));
jest.mock('expo-notifications', () => ({
  cancelAllScheduledNotificationsAsync: async () => void mockCalls.push('cancel'),
  dismissAllNotificationsAsync: async () => void mockCalls.push('dismiss'),
}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-sharing', () => ({}));

const OWN_FILES = [
  'file://db/memento.db',
  'file://db/memento.db-wal',
  'file://db/memento.db-shm',
  'file://db/memento.db.quarantine-2026-11-08',
  'file://db/memento.db-wal.quarantine-2026-11-08',
  'doc/media/a.enc',
  'doc/media/b.enc.tmp',
  'cache/ImagePicker/plain.jpg',
  'cache/ImageManipulator/plain.jpg',
  'cache/backups/Memento-1.memento',
  'cache/DocumentPicker/picked',
];
const OTHER_FILES = ['file://db/memento-device-check.db', 'file://db/other.db', 'cache/other/x'];

const deleteAll = async () => {
  for (const remove of deviceData.deletions) await remove();
};

describe('data on the device (O-033)', () => {
  beforeEach(() => {
    mockFiles.clear();
    mockSecrets.clear();
    mockCalls.length = 0;
    mockOpenConnection = false;
  });

  it('deletes databases, photos, temporary files, notifications, and both keys', async () => {
    [...OWN_FILES, ...OTHER_FILES].forEach((path) => mockFiles.add(path));
    ['memento.database-key.v1', 'memento.media-key.v1'].forEach((name) => mockSecrets.add(name));
    await deleteAll();
    expect([...mockFiles]).toEqual(OTHER_FILES);
    expect(mockSecrets.size).toBe(0);
    expect(mockCalls).toEqual(['cancel', 'dismiss']);
  });

  it('can run again when some or all of it is gone', async () => {
    await deleteAll();
    mockFiles.add('file://db/memento.db-wal');
    await deleteAll();
    expect(mockFiles.size).toBe(0);
  });

  it('keeps the database file while a connection is open', async () => {
    mockFiles.add('file://db/memento.db');
    mockOpenConnection = true;
    await expect(deleteAll()).rejects.toThrow('database is open');
    expect(mockFiles.has('file://db/memento.db')).toBe(true);
  });

  it('finds an older database that was kept aside', async () => {
    mockFiles.add('file://db/memento.db');
    expect(await deviceData.hasQuarantinedDatabase()).toBe(false);
    mockFiles.add('file://db/memento.db.quarantine-2026-11-08');
    expect(await deviceData.hasQuarantinedDatabase()).toBe(true);
  });

  it('remembers the request until it is cleared, and its deletion does not clear it', async () => {
    expect(await deviceData.isDeletionPending()).toBe(false);
    await deviceData.setDeletionPending(true);
    await deleteAll();
    expect(await deviceData.isDeletionPending()).toBe(true);
    await deviceData.setDeletionPending(false);
    await deviceData.setDeletionPending(false);
    expect(await deviceData.isDeletionPending()).toBe(false);
  });
});

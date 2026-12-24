import { openEncryptedDatabase } from '../bootstrap/open-encrypted-database';

import type { FakeEncryptedStorage } from './fake-encrypted-storage';

/**
 * Opens the fake device storage for tests of the whole app, as if the first-run introduction
 * had been read.
 */
export async function startFakeDatabase(storage: FakeEncryptedStorage) {
  const result = await openEncryptedDatabase(storage.dependencies());
  if (result.status === 'ready') {
    await result.db.run(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('introduction', 'seen', '')
       ON CONFLICT (key) DO NOTHING`,
    );
  }
  return result;
}

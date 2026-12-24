import { File, Paths } from 'expo-file-system';

import type { DeviceData } from '@/database/bootstrap/data-deletion';
import { DATABASE_NAME } from '@/database/connection/expo-sql-database';
import { expoBackupFiles } from '@/services/backup/expo-backup-files';
import { deleteDatabaseFiles, hasQuarantinedFiles } from '@/services/files/expo-database-files';
import { deleteAllMedia } from '@/services/media/expo-media-store';
import { clearNotifications } from '@/services/notifications/clear-notifications';
import { MEDIA_KEY_NAME } from '@/services/security/media-key';
import {
  createSecureStoreKeyStore,
  DATABASE_KEY_NAME,
} from '@/services/security/secure-store-key-store';

/** An empty file outside the database, which is itself deleted. */
const pendingFile = () => new File(Paths.document, 'delete-all-data.pending');

/** Everything Memento keeps on this phone (O-033). Add new kinds of stored data here. */
export const deviceData: DeviceData = {
  isDeletionPending: async () => pendingFile().exists,
  async setDeletionPending(pending) {
    const file = pendingFile();
    if (pending) file.create({ overwrite: true });
    else if (file.exists) file.delete();
  },
  hasQuarantinedDatabase: () => hasQuarantinedFiles(DATABASE_NAME),
  deletions: [
    () => deleteDatabaseFiles(DATABASE_NAME),
    deleteAllMedia,
    () => expoBackupFiles.purge(),
    clearNotifications,
    () => createSecureStoreKeyStore(DATABASE_KEY_NAME).remove(),
    () => createSecureStoreKeyStore(MEDIA_KEY_NAME).remove(),
  ],
};

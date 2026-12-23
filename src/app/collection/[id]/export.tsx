import { useLocalSearchParams } from 'expo-router';

import { BackupScreen } from '@/features/backup/backup-screen';

export default function ExportCollectionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BackupScreen collectionId={id} />;
}

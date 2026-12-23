import { createContext, useContext, type ReactNode } from 'react';

import type { BackupService } from './backup-service';

const BackupContext = createContext<BackupService | null>(null);

export function BackupServiceProvider({
  service,
  children,
}: {
  service: BackupService;
  children: ReactNode;
}) {
  return <BackupContext.Provider value={service}>{children}</BackupContext.Provider>;
}

export function useBackupService(): BackupService {
  const service = useContext(BackupContext);
  if (!service) throw new Error('BackupServiceProvider is not mounted');
  return service;
}

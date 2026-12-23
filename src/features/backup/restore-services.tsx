import { createContext, useContext, type ReactNode } from 'react';

import type { BackupSummary, RestoreService } from './restore-service';

export type RestoreServices = {
  service: RestoreService;
  /** Starts the app again on the restored data; every open screen shows the old one. */
  onRestored: (summary: BackupSummary) => void;
};

const RestoreContext = createContext<RestoreServices | null>(null);

export function RestoreServicesProvider({
  services,
  children,
}: {
  services: RestoreServices;
  children: ReactNode;
}) {
  return <RestoreContext.Provider value={services}>{children}</RestoreContext.Provider>;
}

export function useRestoreServices(): RestoreServices {
  const services = useContext(RestoreContext);
  if (!services) throw new Error('RestoreServicesProvider is not mounted');
  return services;
}

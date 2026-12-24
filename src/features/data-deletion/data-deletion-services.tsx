import { createContext, useContext, type ReactNode } from 'react';

export type DataDeletionServices = {
  /** Whether an older database that could not be opened is still kept on the phone (O-019). */
  hasQuarantinedDatabase: () => Promise<boolean>;
  /**
   * Deletes everything and starts the app again, empty (O-033). Rejects only when the deletion
   * could not begin; nothing is deleted then.
   */
  deleteAll: () => Promise<void>;
};

const DataDeletionContext = createContext<DataDeletionServices | null>(null);

export function DataDeletionProvider({
  services,
  children,
}: {
  services: DataDeletionServices;
  children: ReactNode;
}) {
  return <DataDeletionContext.Provider value={services}>{children}</DataDeletionContext.Provider>;
}

export function useDataDeletion(): DataDeletionServices {
  const services = useContext(DataDeletionContext);
  if (!services) throw new Error('DataDeletionProvider is not mounted');
  return services;
}

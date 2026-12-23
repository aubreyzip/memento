import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

import type { SettingController } from '@/features/settings/setting-controller';

import type { AppLock } from './app-lock';

export type AppLockServices = {
  lock: AppLock;
  setting: SettingController<'appLock'>;
  autoLock: SettingController<'autoLock'>;
};

const AppLockContext = createContext<AppLockServices | null>(null);

export function AppLockProvider({
  services,
  children,
}: {
  services: AppLockServices;
  children: ReactNode;
}) {
  return <AppLockContext.Provider value={services}>{children}</AppLockContext.Provider>;
}

function useServices(): AppLockServices {
  const services = useContext(AppLockContext);
  if (!services) throw new Error('AppLockProvider is not mounted');
  return services;
}

/** The lock and whether the app is locked now. */
export function useAppLock() {
  const { lock } = useServices();
  return { lock, state: useSyncExternalStore(lock.subscribe, lock.getState) };
}

/** What Settings shows and changes. */
export function useAppLockSettings() {
  const { lock, setting, autoLock } = useServices();
  return {
    lock,
    enabled: useSyncExternalStore(setting.subscribe, setting.getValue) === 'on',
    autoLock: useSyncExternalStore(autoLock.subscribe, autoLock.getValue),
    setAutoLock: autoLock.setValue,
  };
}

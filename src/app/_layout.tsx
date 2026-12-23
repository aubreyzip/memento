import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';

import { startDatabase } from '@/database/bootstrap/start-database';
import type { ClosableSqlDatabase } from '@/database/connection/sql-database';
import { AppearanceProvider, useAppearance } from '@/design-system/appearance-provider';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { AppLock } from '@/features/app-lock/app-lock';
import { AppLockProvider } from '@/features/app-lock/app-lock-context';
import { LockGate } from '@/features/app-lock/lock-gate';
import {
  CatalogServicesProvider,
  createCatalogServices,
} from '@/features/catalog/catalog-services';
import { createDeviceCheckEnv } from '@/features/device-checks/device-check-env';
import { DeviceChecksScreen } from '@/features/device-checks/device-checks-screen';
import { ReminderScheduler } from '@/features/reminders/reminder-scheduler';
import {
  ReminderServicesProvider,
  useOpenEntryFromNotification,
} from '@/features/reminders/reminder-services';
import { ReminderSync } from '@/features/reminders/reminder-sync';
import { CurrencySettingProvider } from '@/features/settings/currency-setting';
import { SettingController } from '@/features/settings/setting-controller';
import { DatabaseGate } from '@/features/startup/database-gate';
import { StartupLoadingScreen } from '@/features/startup/startup-screens';
import { createI18n } from '@/localization/i18n';
import { LocalizationProvider, useTranslation } from '@/localization/localization-provider';
import { SqliteSettingsRepository } from '@/repositories/sqlite-settings-repository';
import { randomUUID } from '@/services/ids/random-uuid';
import { deviceTimeZone } from '@/services/locale/device-time-zone';
import { createDeviceMediaPorts } from '@/services/media/device-media';
import { createExpoNotificationPort } from '@/services/notifications/expo-notification-port';
import { createExpoDeviceAuth } from '@/services/security/expo-device-auth';
import { createExpoScreenProtection } from '@/services/security/expo-screen-protection';

/**
 * Developer-only on-device checks (O-017): a development build started with
 * EXPO_PUBLIC_DEVICE_CHECKS=1 runs them instead of the app and never opens the app database.
 * `__DEV__` is false in release builds, so this branch can never run there.
 */
const RUN_DEVICE_CHECKS = __DEV__ && process.env.EXPO_PUBLIC_DEVICE_CHECKS === '1';

export default function RootLayout() {
  if (RUN_DEVICE_CHECKS) return <DeviceChecksScreen createEnv={createDeviceCheckEnv} />;
  // Startup and recovery screens render outside the settings providers (O-044).
  return <DatabaseGate start={startDatabase}>{(db) => <App db={db} />}</DatabaseGate>;
}

function createAppServices(db: ClosableSqlDatabase) {
  const settings = new SqliteSettingsRepository(db);
  let scheduler: ReminderScheduler | undefined;
  const catalog = createCatalogServices(
    db,
    { now: () => new Date().toISOString(), newId: randomUUID, timeZone: deviceTimeZone },
    createDeviceMediaPorts(),
    () => scheduler?.requestSync(),
  );
  const notifications = createExpoNotificationPort();
  const reminderScheduler = new ReminderScheduler({
    reminders: catalog.reminders,
    notifications,
    now: () => new Date(),
  });
  scheduler = reminderScheduler;
  const reminderContent = new SettingController('reminderContent', settings);
  const appLock = new SettingController('appLock', settings);
  const autoLock = new SettingController('autoLock', settings);
  return {
    appearance: new SettingController('appearance', settings),
    language: new SettingController('language', settings),
    currency: new SettingController('defaultCurrency', settings),
    reminderContent,
    appLock: {
      setting: appLock,
      autoLock,
      lock: new AppLock({
        setting: appLock,
        autoLock,
        reminderContent,
        auth: createExpoDeviceAuth(),
        screen: createExpoScreenProtection(),
        now: Date.now,
      }),
    },
    i18n: createI18n(),
    catalog,
    scheduler: reminderScheduler,
    reminders: {
      notifications,
      content: reminderContent,
      requestSync: () => reminderScheduler.requestSync(),
    },
  };
}

function App({ db }: { db: ClosableSqlDatabase }) {
  const [services] = useState(() => createAppServices(db));
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  useEffect(() => {
    let current = true;
    // Load saved preferences before the first app frame, so the theme does not flash.
    Promise.all([
      services.appearance.load(),
      services.language.load(),
      services.currency.load(),
      services.reminderContent.load(),
      services.appLock.setting.load(),
      services.appLock.autoLock.load(),
      // Plaintext left by an interrupted photo intake is removed at every start (SDD §9).
      services.catalog.photos.purgeTemporary(),
    ]).finally(() => {
      if (!current) return;
      // Locks before the first screen appears, when app lock is on.
      services.appLock.lock.start();
      setSettingsLoaded(true);
    });
    return () => {
      current = false;
    };
  }, [services]);

  if (!settingsLoaded) return <StartupLoadingScreen />;

  return (
    <LocalizationProvider store={services.language} i18nInstance={services.i18n}>
      <AppearanceProvider controller={services.appearance}>
        <CurrencySettingProvider controller={services.currency}>
          <CatalogServicesProvider services={services.catalog}>
            <ReminderServicesProvider services={services.reminders}>
              <ReminderSync scheduler={services.scheduler} content={services.reminderContent} />
              <AppLockProvider services={services.appLock}>
                <NavigationTheme>
                  <LockGate>
                    <RootStack />
                  </LockGate>
                </NavigationTheme>
              </AppLockProvider>
            </ReminderServicesProvider>
          </CatalogServicesProvider>
        </CurrencySettingProvider>
      </AppearanceProvider>
    </LocalizationProvider>
  );
}

/**
 * Primary areas live in `(tabs)`; Quick Capture opens as a modal over any of them (SDD §7.1).
 * Pushed screens share one calm header: the cream background without a shadow line, so the
 * header reads as part of the page.
 */
function RootStack() {
  const { t } = useTranslation();
  const c = useThemeColors();
  // A tapped reminder opens its entry (SDD §11, T-019).
  useOpenEntryFromNotification();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.background },
        headerShadowVisible: false,
        headerTintColor: c.primary,
        headerTitleStyle: { color: c.textPrimary, fontWeight: '600' },
        contentStyle: { backgroundColor: c.background },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="capture" options={{ presentation: 'modal', title: t('capture.title') }} />
      <Stack.Screen name="catalog/index" options={{ title: t('catalog.title') }} />
      <Stack.Screen name="inbox" options={{ title: t('inbox.title') }} />
    </Stack>
  );
}

function NavigationTheme({ children }: { children: ReactNode }) {
  const { scheme, colors: c } = useAppearance();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: c.primary,
          background: c.background,
          card: c.surface,
          text: c.textPrimary,
          border: c.border,
          // Badges indicate state, so they use `primary`, never the decorative accent (O-042).
          notification: c.primary,
        },
      }}>
      {children}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}

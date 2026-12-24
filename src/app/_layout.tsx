import Constants from 'expo-constants';
import {
  DarkTheme,
  DefaultTheme,
  router,
  Stack,
  ThemeProvider,
  useRootNavigationState,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { startDatabase } from '@/database/bootstrap/start-database';
import type { ClosableSqlDatabase } from '@/database/connection/sql-database';
import { AppearanceProvider, useAppearance } from '@/design-system/appearance-provider';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { BackupService } from '@/features/backup/backup-service';
import { BackupServiceProvider } from '@/features/backup/backup-services';
import { RestoredScreen } from '@/features/backup/restore-screen';
import { RestoreService, type BackupSummary } from '@/features/backup/restore-service';
import { RestoreServicesProvider } from '@/features/backup/restore-services';
import {
  CatalogServicesProvider,
  createCatalogServices,
} from '@/features/catalog/catalog-services';
import { DataDeletionProvider } from '@/features/data-deletion/data-deletion-services';
import { createDeviceCheckEnv } from '@/features/device-checks/device-check-env';
import { DeviceChecksScreen } from '@/features/device-checks/device-checks-screen';
import { IntroductionScreen } from '@/features/introduction/introduction-screen';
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
import { SqliteBackupRepository } from '@/repositories/backup-repository';
import { SqliteRestoreRepository } from '@/repositories/restore-repository';
import { SqliteSettingsRepository } from '@/repositories/sqlite-settings-repository';
import { createDeviceBackupPorts, openStagingDatabase } from '@/services/backup/device-backup';
import { deviceData } from '@/services/data/device-data';
import { randomUUID } from '@/services/ids/random-uuid';
import { deviceTimeZone } from '@/services/locale/device-time-zone';
import { createDeviceMediaPorts } from '@/services/media/device-media';
import { createExpoNotificationPort } from '@/services/notifications/expo-notification-port';

/**
 * Developer-only on-device checks (O-017): a development build started with
 * EXPO_PUBLIC_DEVICE_CHECKS=1 runs them instead of the app and never opens the app database.
 * `__DEV__` is false in release builds, so this branch can never run there.
 */
const RUN_DEVICE_CHECKS = __DEV__ && process.env.EXPO_PUBLIC_DEVICE_CHECKS === '1';

export default function RootLayout() {
  if (RUN_DEVICE_CHECKS) return <DeviceChecksScreen createEnv={createDeviceCheckEnv} />;
  // Startup and recovery screens render outside the settings providers (O-044).
  return (
    <DatabaseGate start={startDatabase}>
      {(db, start) => <AppSession db={db} {...start} />}
    </DatabaseGate>
  );
}

/**
 * Runs the app on the open database, and starts it again after a restore: with new services and
 * screens, so nothing keeps showing or saving data that was replaced. The router forgets its
 * screens while `RestoredScreen` is shown, so the new session begins on Home.
 */
function AppSession({
  db,
  restoring,
  restart,
}: {
  db: ClosableSqlDatabase;
  restoring: boolean;
  restart: () => void;
}) {
  const [session, setSession] = useState<{ id: number; restored: BackupSummary | null }>({
    id: 0,
    restored: null,
  });
  return (
    <App
      key={session.id}
      db={db}
      restored={session.restored}
      openRestore={restoring && session.id === 0}
      onRestored={(restored) => setSession(({ id }) => ({ id: id + 1, restored }))}
      restart={restart}
    />
  );
}

function createAppServices(db: ClosableSqlDatabase) {
  const now = () => new Date().toISOString();
  const backupPorts = createDeviceBackupPorts();
  const settings = new SqliteSettingsRepository(db);
  const media = createDeviceMediaPorts();
  let scheduler: ReminderScheduler | undefined;
  const catalog = createCatalogServices(
    db,
    { now, newId: randomUUID, timeZone: deviceTimeZone },
    media,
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
  return {
    introduction: new SettingController('introduction', settings),
    appearance: new SettingController('appearance', settings),
    language: new SettingController('language', settings),
    currency: new SettingController('defaultCurrency', settings),
    reminderContent,
    i18n: createI18n(),
    catalog,
    backup: new BackupService({
      records: new SqliteBackupRepository(db),
      media,
      ...backupPorts,
      appVersion: Constants.expoConfig?.version ?? '',
      now: () => new Date(),
    }),
    restore: new RestoreService({
      live: new SqliteRestoreRepository(db, now),
      openStaging: openStagingDatabase,
      media,
      ...backupPorts,
      newId: randomUUID,
      now,
    }),
    scheduler: reminderScheduler,
    reminders: {
      notifications,
      content: reminderContent,
      requestSync: () => reminderScheduler.requestSync(),
    },
  };
}

function App({
  db,
  restored,
  openRestore,
  onRestored,
  restart,
}: {
  db: ClosableSqlDatabase;
  /** The restore this session follows, until the user continues. */
  restored: BackupSummary | null;
  /** Start with the restore screen (chosen on the recovery screen). */
  openRestore: boolean;
  onRestored: (summary: BackupSummary) => void;
  /** Opens the database again, from the start. */
  restart: () => void;
}) {
  const [services] = useState(() => createAppServices(db));
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [announced, setAnnounced] = useState(restored);
  const [introducing, setIntroducing] = useState(false);

  const finishIntroduction = useCallback(() => {
    setIntroducing(false);
    // If this cannot be saved, the introduction is shown once more at the next start.
    services.introduction.setValue('seen').catch(() => {});
  }, [services]);

  const deleteAll = async () => {
    await deviceData.setDeletionPending(true);
    // Startup deletes everything before it opens a new database, also if the app stops here.
    await services.scheduler.stop();
    // While the database is still open, startup deletes nothing of it and says so.
    await db.close().catch(() => {});
    restart();
  };

  useEffect(() => {
    let current = true;
    // Load saved preferences before the first app frame, so the theme does not flash.
    Promise.all([
      services.appearance.load(),
      services.language.load(),
      services.currency.load(),
      services.reminderContent.load(),
      services.introduction.load(),
      // Plaintext left by an interrupted photo intake is removed at every start (SDD §9).
      services.catalog.photos.purgeTemporary(),
      // Encrypted backups the user has already saved or shared, or left unfinished.
      services.backup.purgeTemporary(),
      // Photo files of a restore that was interrupted.
      services.restore.cleanUp(),
    ]).finally(() => {
      if (!current) return;
      // Someone with a backup to restore has used Memento before.
      if (openRestore) finishIntroduction();
      else setIntroducing(services.introduction.getValue() === 'new');
      setSettingsLoaded(true);
    });
    return () => {
      current = false;
    };
  }, [services, openRestore, finishIntroduction]);

  if (!settingsLoaded) return <StartupLoadingScreen />;

  return (
    <LocalizationProvider store={services.language} i18nInstance={services.i18n}>
      <AppearanceProvider controller={services.appearance}>
        <CurrencySettingProvider controller={services.currency}>
          <CatalogServicesProvider services={services.catalog}>
            <ReminderServicesProvider services={services.reminders}>
              <ReminderSync scheduler={services.scheduler} content={services.reminderContent} />
              <BackupServiceProvider service={services.backup}>
                <RestoreServicesProvider services={{ service: services.restore, onRestored }}>
                  <DataDeletionProvider
                    services={{
                      hasQuarantinedDatabase: deviceData.hasQuarantinedDatabase,
                      deleteAll,
                    }}>
                    <NavigationTheme>
                      {announced ? (
                        <RestoredScreen summary={announced} onContinue={() => setAnnounced(null)} />
                      ) : introducing ? (
                        <IntroductionScreen onDone={finishIntroduction} />
                      ) : (
                        <RootStack openRestore={openRestore} />
                      )}
                    </NavigationTheme>
                  </DataDeletionProvider>
                </RestoreServicesProvider>
              </BackupServiceProvider>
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
function RootStack({ openRestore }: { openRestore: boolean }) {
  const { t } = useTranslation();
  const c = useThemeColors();
  // A tapped reminder opens its entry (SDD §11, T-019).
  useOpenEntryFromNotification();
  const ready = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (!ready || !openRestore) return;
    // On the next tick, once the first screens are mounted (see `useOpenEntryFromNotification`).
    const timer = setTimeout(() => router.push('/restore'), 0);
    return () => clearTimeout(timer);
  }, [openRestore, ready]);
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
      <Stack.Screen name="backup" options={{ title: t('backup.title') }} />
      <Stack.Screen name="restore" options={{ title: t('restore.title') }} />
      <Stack.Screen name="import" options={{ title: t('importCollection.title') }} />
      <Stack.Screen
        name="collection/[id]/export"
        options={{ title: t('exportCollection.title') }}
      />
      <Stack.Screen name="delete-data" options={{ title: t('deleteData.title') }} />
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

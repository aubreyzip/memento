import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';

import { ToastProvider } from '@/components/toast';
import { startDatabase } from '@/database/bootstrap/start-database';
import type { ClosableSqlDatabase } from '@/database/connection/sql-database';
import { AppearanceProvider, useAppearance } from '@/design-system/appearance-provider';
import { useReducedMotion } from '@/design-system/motion';
import {
  CatalogServicesProvider,
  createCatalogServices,
} from '@/features/catalog/catalog-services';
import { createDeviceCheckEnv } from '@/features/device-checks/device-check-env';
import { DeviceChecksScreen } from '@/features/device-checks/device-checks-screen';
import { CurrencySettingProvider } from '@/features/settings/currency-setting';
import { SettingController } from '@/features/settings/setting-controller';
import { DatabaseGate } from '@/features/startup/database-gate';
import { StartupLoadingScreen } from '@/features/startup/startup-screens';
import { createI18n } from '@/localization/i18n';
import { LocalizationProvider, useTranslation } from '@/localization/localization-provider';
import { SqliteSettingsRepository } from '@/repositories/sqlite-settings-repository';
import { randomUUID } from '@/services/ids/random-uuid';
import { createDeviceMediaPorts } from '@/services/media/device-media';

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
  return {
    appearance: new SettingController('appearance', settings),
    language: new SettingController('language', settings),
    currency: new SettingController('defaultCurrency', settings),
    i18n: createI18n(),
    catalog: createCatalogServices(
      db,
      { now: () => new Date().toISOString(), newId: randomUUID },
      createDeviceMediaPorts(),
    ),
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
      // Plaintext left by an interrupted photo intake is removed at every start (SDD §9).
      services.catalog.photos.purgeTemporary(),
    ]).finally(() => current && setSettingsLoaded(true));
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
            <NavigationTheme>
              <ToastProvider>
                <RootStack />
              </ToastProvider>
            </NavigationTheme>
          </CatalogServicesProvider>
        </CurrencySettingProvider>
      </AppearanceProvider>
    </LocalizationProvider>
  );
}

/**
 * Primary areas live in `(tabs)`; Quick Capture opens as a modal over any of them (SDD §7.1).
 * Screens slide in from the side and Quick Capture rises from the bottom, matching where each
 * comes from; with reduced motion they appear without animation (O-060).
 */
function RootStack() {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  return (
    <Stack screenOptions={{ animation: reduced ? 'none' : 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="capture"
        options={{
          presentation: 'modal',
          title: t('capture.title'),
          animation: reduced ? 'none' : 'slide_from_bottom',
        }}
      />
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

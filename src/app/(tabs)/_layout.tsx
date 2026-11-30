import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/design-system/icons';
import { radius, spacing } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { QuickAddButton } from '@/features/capture/quick-add-button';
import type { TranslationKey } from '@/localization/i18n';
import { useTranslation } from '@/localization/localization-provider';

const TABS: {
  name: string;
  label: TranslationKey;
  icon: { selected: IconName; unselected: IconName };
}[] = [
  { name: 'index', label: 'nav.home', icon: { selected: 'home', unselected: 'home-outline' } },
  {
    name: 'collections',
    label: 'nav.collections',
    icon: { selected: 'albums', unselected: 'albums-outline' },
  },
  {
    name: 'search',
    label: 'nav.search',
    icon: { selected: 'search', unselected: 'search-outline' },
  },
  {
    name: 'settings',
    label: 'nav.settings',
    icon: { selected: 'settings', unselected: 'settings-outline' },
  },
];

/** Tab bar height above the system navigation inset. */
const TAB_BAR_HEIGHT = 68;

/**
 * The four primary areas (B-008). Tab screens draw their own large titles, so the native header
 * is hidden. The selected tab has a filled icon (O-046) on an indicator pill and a bold label:
 * two cues besides color (O-042). Quick Add floats above the bar on every area.
 */
export default function TabsLayout() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const barHeight = TAB_BAR_HEIGHT + insets.bottom;

  return (
    <View style={styles.fill}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: c.textPrimary,
          tabBarInactiveTintColor: c.textSecondary,
          tabBarStyle: {
            backgroundColor: c.background,
            borderTopColor: c.border,
            height: barHeight,
            paddingTop: spacing.sm,
            elevation: 0,
          },
          sceneStyle: { backgroundColor: c.background },
        }}>
        {TABS.map(({ name, label, icon }) => (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title: t(label),
              tabBarAccessibilityLabel: t(label),
              tabBarIcon: ({ focused }) => (
                <View style={[styles.indicator, focused && { backgroundColor: c.highlight }]}>
                  <Icon
                    name={focused ? icon.selected : icon.unselected}
                    color={focused ? c.primary : c.textSecondary}
                    size={22}
                  />
                </View>
              ),
              tabBarLabel: ({ focused, color }) => (
                <Text
                  numberOfLines={1}
                  style={[styles.label, { color }, focused && styles.labelFocused]}>
                  {t(label)}
                </Text>
              ),
            }}
          />
        ))}
      </Tabs>
      <QuickAddButton bottom={barHeight + spacing.md} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  indicator: {
    width: 56,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    marginTop: 2,
  },
  labelFocused: {
    fontWeight: '700',
  },
});

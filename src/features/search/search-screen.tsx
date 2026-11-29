import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState } from '@/components/screen-states';
import { spacing } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { QUICK_ADD_CLEARANCE, QuickAddButton } from '@/features/capture/quick-add-button';
import { useTranslation } from '@/localization/localization-provider';

/**
 * Search is built in Phase 4 (O-060). Until then the tab says so plainly and offers the ways to
 * find things that exist today, instead of a dead end.
 */
export function SearchScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <View style={[styles.fill, { backgroundColor: c.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <EmptyState
          icon="search-outline"
          title={t('search.placeholderTitle')}
          body={t('search.placeholderBody')}>
          <Button
            variant="filled"
            icon="albums-outline"
            label={t('search.browseCollections')}
            onPress={() => router.navigate('/collections')}
          />
          <Button
            icon="file-tray-outline"
            label={t('search.openInbox')}
            onPress={() => router.push('/inbox')}
          />
        </EmptyState>
      </ScrollView>
      <QuickAddButton />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.md,
    paddingBottom: QUICK_ADD_CLEARANCE,
  },
});

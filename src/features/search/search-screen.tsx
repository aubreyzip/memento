import { router } from 'expo-router';

import { Button } from '@/components/button';
import { EmptyState, FadeIn } from '@/components/feedback';
import { Screen, ScreenHeader } from '@/components/layout';
import { useTranslation } from '@/localization/localization-provider';

/**
 * Search is built in Phase 4. Until then the tab says plainly what it will do and offers the two
 * ways to find things that exist today, instead of a fake search field.
 */
export function SearchScreen() {
  const { t } = useTranslation();
  return (
    <Screen tab>
      <ScreenHeader title={t('nav.search')} />
      <FadeIn>
        <EmptyState
          icon="search-outline"
          title={t('search.placeholderTitle')}
          body={t('search.placeholderBody')}>
          <Button
            icon="albums-outline"
            label={t('search.browseCollections')}
            onPress={() => router.navigate('/collections')}
          />
          <Button
            variant="quiet"
            icon="file-tray-outline"
            label={t('search.openInbox')}
            onPress={() => router.push('/inbox')}
          />
        </EmptyState>
      </FadeIn>
    </Screen>
  );
}

import { router } from 'expo-router';

import { useTranslation } from '@/localization/localization-provider';

import { Button } from './button';
import { EmptyState } from './feedback';
import { Screen } from './layout';

/** For a link to something that does not exist (a removed item, an unknown route parameter). */
export function NotFoundScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <EmptyState icon="help-circle-outline" title={t('errors.not-found')}>
        <Button label={t('common.goBack')} onPress={() => router.back()} />
      </EmptyState>
    </Screen>
  );
}

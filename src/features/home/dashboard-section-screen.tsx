import { router, Stack } from 'expo-router';

import { Button } from '@/components/button';
import { EmptyState, FadeIn, LoadingView } from '@/components/feedback';
import { Screen } from '@/components/layout';
import { DASHBOARD, isDashboardSection, type DashboardSection } from '@/domain/dashboard';
import { toIsoDate } from '@/domain/dates';
import { useCatalogData } from '@/features/catalog/catalog-services';
import { loadLookup } from '@/features/search/search-lookup';
import { useTranslation } from '@/localization/localization-provider';

import { loadDashboardSection } from './dashboard-data';
import { DashboardRows } from './dashboard-section';

/** "See all" for one Home section: the same entries as on Home, up to `fullListLimit` (O-067). */
export function DashboardSectionScreen({ section }: { section: string | undefined }) {
  const { t } = useTranslation();
  if (!isDashboardSection(section)) {
    return (
      <Screen>
        <EmptyState icon="help-circle-outline" title={t('errors.not-found')}>
          <Button label={t('common.goBack')} onPress={() => router.back()} />
        </EmptyState>
      </Screen>
    );
  }
  return <SectionList section={section} />;
}

function SectionList({ section }: { section: DashboardSection }) {
  const { t } = useTranslation();
  const { data } = useCatalogData(async (services) => {
    const today = toIsoDate(new Date());
    const [lookup, list] = await Promise.all([
      loadLookup(services),
      loadDashboardSection(services, section, DASHBOARD.fullListLimit, today),
    ]);
    return { lookup, list, today };
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: t(`home.section.${section}`) }} />
      {!data ? (
        <LoadingView />
      ) : data.list.items.length === 0 ? (
        <EmptyState icon="checkmark-circle-outline" title={t('home.sectionEmpty')} />
      ) : (
        <FadeIn>
          <DashboardRows items={data.list.items} lookup={data.lookup} today={data.today} />
        </FadeIn>
      )}
    </Screen>
  );
}

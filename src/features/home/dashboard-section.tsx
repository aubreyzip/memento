import { router } from 'expo-router';

import { Button } from '@/components/button';
import { Group, Section } from '@/components/layout';
import { ListRow } from '@/features/catalog/list-row';
import type { SearchLookup } from '@/features/search/search-display';
import { useTranslation } from '@/localization/localization-provider';

import { dashboardRow, type DashboardItem, type DashboardSectionData } from './dashboard-data';

/** The rows of a dashboard section, each opening its entry. */
export function DashboardRows({
  items,
  lookup,
  today,
}: {
  items: readonly DashboardItem[];
  lookup: SearchLookup;
  today: string;
}) {
  const { t, language } = useTranslation();
  return (
    <Group>
      {items.map((item) => {
        const row = dashboardRow(item, lookup, today, t, language);
        return (
          <ListRow
            key={row.id}
            icon={row.icon}
            accent={row.accent}
            title={row.title}
            subtitle={row.subtitle}
            meta={row.meta}
            badges={row.badges}
            onPress={() => router.push(`/entry/${row.id}`)}
          />
        );
      })}
    </Group>
  );
}

/** A Home section: its title, "See all" when more qualify, and its first entries (O-067). */
export function DashboardSectionView({
  data,
  lookup,
  today,
}: {
  data: DashboardSectionData;
  lookup: SearchLookup;
  today: string;
}) {
  const { t } = useTranslation();
  const label = t(`home.section.${data.section}`);
  return (
    <Section
      label={label}
      trailing={
        data.hasMore ? (
          <Button
            variant="quiet"
            size="small"
            label={t('home.seeAll')}
            accessibilityLabel={t('home.seeAllLabel', { section: label })}
            onPress={() => router.push(`/home/${data.section}`)}
          />
        ) : null
      }>
      <DashboardRows items={data.items} lookup={lookup} today={today} />
    </Section>
  );
}

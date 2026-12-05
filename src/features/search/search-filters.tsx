import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { MultiOptionGroup, OptionGroup, type Option } from '@/components/option-group';
import {
  fitSearchFilters,
  hasSearchFilters,
  type SearchFilter,
  type SearchQuery,
  type SearchScope,
} from '@/domain/search';
import { Icon } from '@/design-system/icons';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { priorityLabel, statusLabel } from '@/features/entries/entry-display';
import { categoryName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { filterChipLabel, filterChoicesFor, type SearchLookup } from './search-display';

export type SearchFilterValues = Omit<SearchQuery, 'text'>;

/**
 * The filter bar: one chip per filter that could narrow this search, on a scrolling line. A chip
 * names its filter and, once set, its value, with a check mark and bold text (never color
 * alone). Pressing a chip opens its choices below the bar; one panel is open at a time.
 * "Include archived" is a plain on/off chip. "Clear all" appears only while a filter is set.
 */
export function SearchFilters({
  query,
  lookup,
  onChange,
  onClearAll,
}: {
  query: SearchQuery;
  lookup: SearchLookup;
  onChange: (filters: SearchFilterValues) => void;
  onClearAll: () => void;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState<SearchFilter | null>(null);
  const choices = filterChoicesFor(query, lookup);
  // A panel whose filter stopped applying (e.g. Status after choosing the Inbox) closes.
  const panel = open && choices.filters.includes(open) ? open : null;

  const toggle = (filter: SearchFilter) => {
    animateNextLayout(reduced);
    setOpen(panel === filter ? null : filter);
  };
  const close = () => {
    animateNextLayout(reduced);
    setOpen(null);
  };
  /** Applies a change, dropping statuses and priorities the new query no longer offers. */
  const change = (partial: Partial<SearchFilterValues>) => {
    const next = { ...query, ...partial };
    const fitted = fitSearchFilters(next, filterChoicesFor(next, lookup));
    onChange({
      scope: fitted.scope,
      categoryId: fitted.categoryId,
      statuses: fitted.statuses,
      priorities: fitted.priorities,
      tagIds: fitted.tagIds,
      includeArchived: fitted.includeArchived,
    });
  };

  return (
    <View style={styles.filters}>
      <View accessibilityRole="toolbar" accessibilityLabel={t('search.filtersLabel')}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.bar}>
          {choices.filters.map((filter) => {
            const { label, active } = filterChipLabel(filter, query, lookup, t);
            return filter === 'archived' ? (
              <FilterChip
                key={filter}
                label={label}
                active={active}
                onPress={() => change({ includeArchived: !query.includeArchived })}
              />
            ) : (
              <FilterChip
                key={filter}
                label={label}
                active={active}
                expanded={panel === filter}
                onPress={() => toggle(filter)}
              />
            );
          })}
          {hasSearchFilters(query) ? (
            <Button
              variant="quiet"
              size="small"
              label={t('search.clearAll')}
              onPress={() => {
                close();
                onClearAll();
              }}
            />
          ) : null}
        </ScrollView>
      </View>
      {panel && panel !== 'archived' ? (
        <FilterPanel
          filter={panel}
          query={query}
          lookup={lookup}
          statuses={choices.statuses}
          priorities={choices.priorities}
          onChange={change}
          onChosen={close}
        />
      ) : null}
    </View>
  );
}

/**
 * The choices for one filter. Where and Category take one value, so choosing closes the panel;
 * Status, Priority, and Tags take several and stay open.
 */
function FilterPanel({
  filter,
  query,
  lookup,
  statuses,
  priorities,
  onChange,
  onChosen,
}: {
  filter: Exclude<SearchFilter, 'archived'>;
  query: SearchQuery;
  lookup: SearchLookup;
  statuses: SearchQuery['statuses'];
  priorities: SearchQuery['priorities'];
  onChange: (partial: Partial<SearchFilterValues>) => void;
  onChosen: () => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const label = t(`search.filter.${filter}`);
  // Archived collections and categories are offered only with archived entries, or while chosen.
  const offered = (item: { id: string; archivedAt: string | null }, chosen: boolean) =>
    !item.archivedAt || query.includeArchived || chosen;

  let content;
  switch (filter) {
    case 'collection': {
      const options: Option<string>[] = [
        { value: 'everywhere', label: t('search.everywhere') },
        { value: 'inbox', label: t('inbox.title') },
        ...[...lookup.collections.values()]
          .filter((item) =>
            offered(
              item,
              query.scope.kind === 'collection' && query.scope.collectionId === item.id,
            ),
          )
          .map((item) => ({ value: `collection:${item.id}`, label: item.name })),
      ];
      content = (
        <OptionGroup
          accessibilityLabel={label}
          layout="scroll"
          options={options}
          value={scopeValue(query.scope)}
          onChange={(value) => {
            onChange({ scope: scopeFromValue(value) });
            onChosen();
          }}
        />
      );
      break;
    }
    case 'category': {
      const options: Option<string>[] = [
        { value: 'any', label: t('search.anyCategory') },
        ...[...lookup.categories.values()]
          .filter((item) => offered(item, query.categoryId === item.id))
          .map((item) => ({ value: `category:${item.id}`, label: categoryName(item, t) })),
      ];
      content = (
        <OptionGroup
          accessibilityLabel={label}
          layout="scroll"
          options={options}
          value={query.categoryId ? `category:${query.categoryId}` : 'any'}
          onChange={(value) => {
            onChange({ categoryId: value === 'any' ? null : value.slice('category:'.length) });
            onChosen();
          }}
        />
      );
      break;
    }
    case 'status':
      content = (
        <MultiOptionGroup
          accessibilityLabel={label}
          options={statuses.map((status) => ({ value: status, label: statusLabel(status, t) }))}
          values={query.statuses}
          onChange={(next) => onChange({ statuses: next })}
        />
      );
      break;
    case 'priority':
      content = (
        <MultiOptionGroup
          accessibilityLabel={label}
          options={priorities.map((priority) => ({
            value: priority,
            label: priorityLabel(priority, t),
          }))}
          values={query.priorities}
          onChange={(next) => onChange({ priorities: next })}
        />
      );
      break;
    case 'tag':
      content = (
        <MultiOptionGroup
          accessibilityLabel={label}
          layout="scroll"
          options={lookup.tags.map((tag) => ({ value: tag.id, label: tag.name }))}
          values={query.tagIds}
          onChange={(next) => onChange({ tagIds: next })}
        />
      );
      break;
  }

  return (
    <View style={[styles.panel, { backgroundColor: c.surface }]}>
      <Text accessibilityRole="header" style={[typography.label, { color: c.textSecondary }]}>
        {label}
      </Text>
      {content}
    </View>
  );
}

/** One chip in the bar. Chips that open a panel say whether it is open. */
function FilterChip({
  label,
  active,
  expanded,
  onPress,
}: {
  label: string;
  active: boolean;
  /** Undefined for the on/off chip, which has no panel. */
  expanded?: boolean;
  onPress: () => void;
}) {
  const c = useThemeColors();
  const toggle = expanded === undefined;
  const foreground = active ? c.onPrimary : c.primary;
  return (
    <Pressable
      accessibilityRole={toggle ? 'checkbox' : 'button'}
      accessibilityLabel={label}
      accessibilityState={toggle ? { checked: active } : { expanded, selected: active }}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { borderColor: c.primary, backgroundColor: active ? c.primary : c.background },
        pressed && styles.pressed,
      ]}>
      {active ? <Icon name="checkmark" size={16} color={foreground} /> : null}
      <Text style={[styles.chipLabel, { color: foreground }, active && styles.chipLabelActive]}>
        {label}
      </Text>
      {toggle ? null : (
        <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={foreground} />
      )}
    </Pressable>
  );
}

function scopeValue(scope: SearchScope): string {
  return scope.kind === 'collection' ? `collection:${scope.collectionId}` : scope.kind;
}

function scopeFromValue(value: string): SearchScope {
  if (value === 'everywhere' || value === 'inbox') return { kind: value };
  return { kind: 'collection', collectionId: value.slice('collection:'.length) };
}

const styles = StyleSheet.create({
  filters: {
    gap: spacing.sm,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingRight: spacing.md,
  },
  chip: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm + 4,
    borderWidth: 1.5,
    borderRadius: radius.pill,
  },
  chipLabel: {
    ...typography.bodySmall,
    fontWeight: '500',
  },
  chipLabelActive: {
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
  panel: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
  },
});

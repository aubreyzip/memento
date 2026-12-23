import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { showDialog } from '@/components/dialog';
import { EmptyState, FadeIn, InlineMessage, LoadingView } from '@/components/feedback';
import { Group, Screen, ScreenHeader, Section } from '@/components/layout';
import { OptionGroup } from '@/components/option-group';
import { toIsoDate } from '@/domain/dates';
import { INBOX } from '@/domain/entry-placement';
import { templateRule } from '@/domain/entry-templates';
import type { EntryLink } from '@/domain/links-tags';
import { IconTile } from '@/design-system/icon-tile';
import { Icon } from '@/design-system/icons';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { categoryIcon } from '@/features/catalog/catalog-display';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { PhotoSection } from '@/features/photos/photo-section';
import { ReminderSection } from '@/features/reminders/reminder-section';
import { categoryName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { entryFacts, statusLabel, type EntryFact } from './entry-display';

/**
 * One entry (FR-040 to FR-047). Reading comes first: where it lives, its title, its status (which
 * can be changed in place, O-021), and its stored facts, shown even when the current template
 * would not offer them (O-022). The three frequent actions sit under the title; housekeeping
 * (Move to Inbox, Archive, Delete) sits apart, under "Manage".
 */
export function EntryDetailScreen({ id }: { id: string }) {
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const { entries, photos } = useCatalogServices();
  const [actionError, setActionError] = useState<string | null>(null);
  const { data, reload } = useCatalogData(async ({ entries, categories, collections }) => {
    const entry = await entries.get(id);
    const assigned = entry?.placement.kind === 'assigned' ? entry.placement : undefined;
    return {
      entry,
      links: entry ? await entries.links(entry.id) : [],
      tags: entry ? await entries.tags(entry.id) : [],
      category: assigned && (await categories.get(assigned.categoryId)),
      collection: assigned && (await collections.get(assigned.collectionId)),
    };
  });

  if (!data) return <LoadingView />;
  const { entry, category, collection, links, tags } = data;
  if (!entry) {
    return (
      <Screen>
        <EmptyState icon="help-circle-outline" title={t('errors.not-found')}>
          <Button
            label={t('common.goBack')}
            // Opened from a notification, there may be no screen behind this one.
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        </EmptyState>
      </Screen>
    );
  }

  const run = async (action: () => Promise<void>) => {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(errorMessage(error, t));
    }
  };
  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      reload();
    });

  const isInbox = entry.placement.kind === 'inbox';

  // FR-033: back to the Inbox; the status is cleared (O-021), so ask first.
  const confirmMoveToInbox = () =>
    showDialog(
      t('entries.moveToInboxTitle'),
      t('entries.moveToInboxBody', { title: entry.title }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('entries.moveToInbox'),
          onPress: () => change(() => entries.update(entry.id, { placement: INBOX })),
        },
      ],
    );

  const confirmDelete = () =>
    showDialog(t('entries.delete.title'), t('entries.delete.body', { title: entry.title }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          run(async () => {
            await photos.deleteEntry(entry.id);
            router.back();
          }),
      },
    ]);

  const statuses = templateRule(category?.templateKey ?? null).statuses;
  const place = [collection?.name, category ? categoryName(category, t) : undefined]
    .filter(Boolean)
    .join(' · ');
  const facts = entryFacts(
    entry,
    category?.templateKey ?? null,
    t,
    language,
    toIsoDate(new Date()),
  );

  const assignButton = (
    <Button
      variant={isInbox ? 'filled' : 'outline'}
      icon={isInbox ? 'folder-open-outline' : 'swap-horizontal-outline'}
      label={isInbox ? t('entries.assign') : t('entries.move')}
      onPress={() => router.push(`/entry/${entry.id}/assign`)}
    />
  );

  return (
    <Screen>
      {/* The large title below is the page title; the header keeps only the back button. */}
      <Stack.Screen options={{ title: entry.title, headerTitle: '' }} />
      <FadeIn>
        <View style={styles.hero}>
          <IconTile
            icon={category ? categoryIcon(category) : 'file-tray-outline'}
            accent={category?.color}
            size={56}
          />
          <View style={styles.heroText}>
            <ScreenHeader size="title" title={entry.title} eyebrow={place || t('entries.inbox')} />
          </View>
        </View>
      </FadeIn>

      {entry.isPinned ? <Chip on="background" icon="pin" label={t('entries.pinned')} /> : null}
      {entry.archivedAt ? (
        <InlineMessage tone="notice" message={t('entries.detail.archivedNotice')} />
      ) : null}
      {actionError ? <InlineMessage message={actionError} /> : null}

      <View style={styles.actions}>
        {isInbox ? assignButton : null}
        <Button
          icon="create-outline"
          label={t('common.edit')}
          onPress={() => router.push(`/entry/${entry.id}/edit`)}
        />
        <Button
          icon={entry.isPinned ? 'pin' : 'pin-outline'}
          label={entry.isPinned ? t('entries.unpin') : t('entries.pin')}
          onPress={() => change(() => entries.setPinned(entry.id, !entry.isPinned))}
        />
        {isInbox ? null : assignButton}
      </View>

      {entry.status && statuses.length > 0 ? (
        <Section label={t('entries.form.status')}>
          <OptionGroup
            accessibilityLabel={t('entries.form.status')}
            options={statuses.map((status) => ({ value: status, label: statusLabel(status, t) }))}
            value={entry.status}
            onChange={(status) => change(() => entries.update(entry.id, { status }))}
          />
        </Section>
      ) : null}

      {facts.length > 0 ? (
        <Group>
          {facts.map((fact) => (
            <FactRow key={fact.key} fact={fact} />
          ))}
        </Group>
      ) : null}

      {entry.description ? (
        <Text selectable style={[typography.body, { color: c.textPrimary }]}>
          {entry.description}
        </Text>
      ) : null}

      <ReminderSection entry={entry} paused={Boolean(entry.archivedAt || collection?.archivedAt)} />

      <PhotoSection entryId={entry.id} />

      {links.length > 0 ? (
        <Section label={t('entries.detail.links')}>
          <Group>
            {links.map((link) => (
              <LinkRow
                key={link.id}
                link={link}
                onOpen={() => run(() => Linking.openURL(link.url))}
              />
            ))}
          </Group>
        </Section>
      ) : null}

      {tags.length > 0 ? (
        <Section label={t('entries.detail.tags')}>
          <View style={styles.chips}>
            {tags.map((tag) => (
              <Chip key={tag.id} on="background" label={tag.name} />
            ))}
          </View>
        </Section>
      ) : null}

      <Section label={t('common.manage')}>
        <Group>
          {isInbox ? null : (
            <ActionRow
              icon="file-tray-outline"
              label={t('entries.moveToInbox')}
              onPress={confirmMoveToInbox}
            />
          )}
          <ActionRow
            icon={entry.archivedAt ? 'arrow-undo-outline' : 'archive-outline'}
            label={entry.archivedAt ? t('common.restore') : t('common.archive')}
            onPress={() => change(() => entries.setArchived(entry.id, !entry.archivedAt))}
          />
          <ActionRow icon="trash-outline" label={t('common.delete')} onPress={confirmDelete} />
        </Group>
      </Section>
    </Screen>
  );
}

/** One stored value: an icon, a small label, and the value; read as one sentence. */
function FactRow({ fact }: { fact: EntryFact }) {
  const c = useThemeColors();
  return (
    <View accessible accessibilityLabel={fact.spoken} style={styles.fact}>
      <Icon name={fact.icon} size={20} color={c.primary} />
      <View style={styles.factText}>
        <Text style={[typography.caption, { color: c.textSecondary }]}>{fact.label}</Text>
        <Text style={[typography.body, { color: c.textPrimary }]}>{fact.value}</Text>
      </View>
    </View>
  );
}

/** A saved link: its title (or host) and the full address; opens in the browser. */
function LinkRow({ link, onOpen }: { link: EntryLink; onOpen: () => void }) {
  const c = useThemeColors();
  const host = link.url.replace(/^https?:\/\//, '').split('/')[0];
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={link.title ?? link.url}
      onPress={onOpen}
      style={({ pressed }) => [styles.fact, pressed && styles.pressed]}>
      <Icon name="link-outline" size={20} color={c.primary} />
      <View style={styles.factText}>
        <Text numberOfLines={1} style={[typography.rowTitle, { color: c.textPrimary }]}>
          {link.title ?? host}
        </Text>
        <Text numberOfLines={1} style={[typography.caption, { color: c.textSecondary }]}>
          {link.url}
        </Text>
      </View>
      <Icon name="open-outline" size={18} color={c.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroText: {
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  fact: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  factText: {
    flex: 1,
    gap: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});

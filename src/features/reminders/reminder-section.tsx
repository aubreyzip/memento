import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { InlineMessage } from '@/components/feedback';
import { Group, Section } from '@/components/layout';
import { Toggle } from '@/components/toggle';
import type { Entry } from '@/domain/entries';
import { reminderState, type Reminder, type ReminderState } from '@/domain/reminders';
import { Icon } from '@/design-system/icons';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { useTranslation } from '@/localization/localization-provider';

import { stateLabel, timingLabel } from './reminder-display';
import { useNotificationAccess, useReminderServices } from './reminder-services';

type Item = { reminder: Reminder; state: ReminderState };

/**
 * An entry's reminders (FR-080 to FR-082): each with what it was set for, its next and last
 * time, and a switch; those whose time has passed sit under "Sent" (O-071). When a reminder
 * should alert but cannot, or may be late, a notice says so and offers the fix (O-069).
 * `paused` is true while the entry or its collection is archived: nothing alerts then.
 */
export function ReminderSection({ entry, paused }: { entry: Entry; paused: boolean }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { reminders } = useCatalogServices();
  const { notifications, requestSync } = useReminderServices();
  const { access, refresh } = useNotificationAccess();
  const { data, reload } = useCatalogData(({ reminders }) => reminders.listForEntry(entry.id));
  const [error, setError] = useState<string | null>(null);

  const now = new Date();
  const schedule = { dateStart: entry.dateStart, recurrence: entry.recurrence };
  const items: Item[] = (data ?? []).map((reminder) => ({
    reminder,
    state: reminderState(reminder, schedule, now),
  }));
  const isSent = (item: Item) => item.reminder.isEnabled && item.state.kind === 'sent';
  const sent = items.filter(isSent);
  const current = items.filter((item) => !isSent(item));
  const willAlert =
    !paused && items.some((item) => item.reminder.isEnabled && item.state.kind === 'upcoming');

  const setEnabled = async (id: string, enabled: boolean) => {
    setError(null);
    try {
      await reminders.setEnabled(id, enabled);
      reload();
    } catch (caught) {
      setError(errorMessage(caught, t));
    }
  };

  // After a permission change, read the access again and schedule what is now allowed.
  const fixAccess = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch {
      // The notice stays; the user can try again.
    }
    await refresh().catch(() => {});
    requestSync();
  };

  let notice: { message: string; action: string; onPress: () => void } | null = null;
  if (willAlert && access && access.permission !== 'granted') {
    notice =
      access.permission === 'undetermined'
        ? {
            message: t('reminders.notificationsOff'),
            action: t('reminders.turnOn'),
            onPress: () => fixAccess(() => notifications.requestPermission()),
          }
        : {
            message: t('reminders.notificationsOff'),
            action: t('reminders.openSettings'),
            onPress: () => fixAccess(() => Linking.openSettings()),
          };
  } else if (willAlert && access && !access.exactAlarms) {
    notice = {
      message: t('reminders.late'),
      action: t('reminders.allowExact'),
      onPress: () => fixAccess(() => notifications.requestExactAlarms()),
    };
  }

  const row = (item: Item) => (
    <ReminderRow
      key={item.reminder.id}
      item={item}
      onOpen={() => router.push(`/entry/${entry.id}/reminder?reminder=${item.reminder.id}`)}
      onToggle={(enabled) => setEnabled(item.reminder.id, enabled)}
    />
  );

  return (
    <Section
      label={t('reminders.label')}
      trailing={
        <Button
          variant="quiet"
          size="small"
          icon="add"
          label={t('reminders.add')}
          onPress={() => router.push(`/entry/${entry.id}/reminder`)}
        />
      }>
      {paused && items.length > 0 ? (
        <InlineMessage tone="notice" message={t('reminders.paused')} />
      ) : null}
      {notice ? (
        <View style={styles.notice}>
          <InlineMessage tone="notice" message={notice.message} />
          <Button size="small" label={notice.action} onPress={notice.onPress} />
        </View>
      ) : null}
      {error ? <InlineMessage message={error} /> : null}

      {current.length > 0 ? (
        <Group>{current.map(row)}</Group>
      ) : data && sent.length === 0 ? (
        <Text style={[typography.bodySmall, { color: c.textSecondary }]}>
          {t('reminders.none')}
        </Text>
      ) : null}

      {sent.length > 0 ? (
        <View style={styles.sent}>
          <Text accessibilityRole="header" style={[typography.label, { color: c.textSecondary }]}>
            {t('reminders.sent')}
          </Text>
          <Group>{sent.map(row)}</Group>
        </View>
      ) : null}
    </Section>
  );
}

/** One reminder: tap to edit; the switch turns it off and on. */
function ReminderRow({
  item,
  onOpen,
  onToggle,
}: {
  item: Item;
  onOpen: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const { reminder, state } = item;
  const timing = timingLabel(reminder.timing, t, language);
  const status = stateLabel(state, reminder.isEnabled, t, language);
  const muted = !reminder.isEnabled || state.kind !== 'upcoming';
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${timing}, ${status}`}
        onPress={onOpen}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <Icon
          name={reminder.isEnabled ? 'alarm-outline' : 'notifications-off-outline'}
          size={20}
          color={c.primary}
        />
        <View style={styles.text}>
          <Text style={[typography.rowTitle, { color: c.textPrimary }]}>{timing}</Text>
          <Text style={[typography.caption, { color: muted ? c.textSecondary : c.textPrimary }]}>
            {status}
          </Text>
        </View>
      </Pressable>
      <Toggle
        value={reminder.isEnabled}
        onChange={onToggle}
        accessibilityLabel={t('reminders.toggle', { timing })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  sent: {
    gap: spacing.sm,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: spacing.md,
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm + 2,
  },
  text: {
    flex: 1,
    gap: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});

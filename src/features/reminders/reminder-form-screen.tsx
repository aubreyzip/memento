import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { Button } from '@/components/button';
import { showDialog } from '@/components/dialog';
import { EmptyState, InlineMessage, LoadingView } from '@/components/feedback';
import { Group, Screen, Section } from '@/components/layout';
import { OptionGroup } from '@/components/option-group';
import {
  addDays,
  localDate,
  localDateTimeToUtc,
  toIsoDate,
  toLocalTime,
  utcToLocal,
} from '@/domain/dates';
import type { Entry } from '@/domain/entries';
import {
  defaultReminderTiming,
  nextFireAt,
  REMINDERS,
  type Reminder,
  type ReminderKind,
  type ReminderTiming,
} from '@/domain/reminders';
import { typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { formatDate, formatLocalTime } from '@/features/entries/entry-format';
import { PickerField } from '@/features/entries/template-fields';
import { useTranslation } from '@/localization/localization-provider';
import { pickDateTime } from '@/services/pickers/pick-date-time';

import { askForReminderAccess } from './reminder-access';
import { daysBeforeLabel, formatMoment } from './reminder-display';
import { useReminderServices } from './reminder-services';

/**
 * Add a reminder to an entry, or edit one when `reminderId` is given (FR-080, O-068): before
 * the entry's date (when it has one) or at a chosen date and time. The first save asks for
 * notification access (O-069).
 */
export function ReminderFormScreen({
  entryId,
  reminderId,
}: {
  entryId: string;
  reminderId?: string;
}) {
  const { t } = useTranslation();
  const { data } = useCatalogData(async ({ entries, reminders }) => ({
    entry: await entries.get(entryId),
    reminder: reminderId ? await reminders.get(reminderId) : undefined,
  }));

  const title = reminderId ? t('reminders.editTitle') : t('reminders.newTitle');
  // A reminder ID must belong to this entry.
  const missing = reminderId !== undefined && data?.reminder?.entryId !== entryId;
  return (
    <>
      <Stack.Screen options={{ title }} />
      {!data ? (
        <LoadingView />
      ) : missing || !data.entry ? (
        <Screen>
          <EmptyState icon="help-circle-outline" title={t('errors.not-found')} />
        </Screen>
      ) : (
        <ReminderForm entry={data.entry} reminder={data.reminder} />
      )}
    </>
  );
}

/** A picker's starting `Date` for a local `HH:MM` time. */
function timeOf(time: string) {
  const base = new Date();
  base.setHours(Number(time.slice(0, 2)), Number(time.slice(3)), 0, 0);
  return base;
}

function ReminderForm({ entry, reminder }: { entry: Entry; reminder: Reminder | undefined }) {
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const { reminders } = useCatalogServices();
  const { notifications, requestSync } = useReminderServices();
  const schedule = { dateStart: entry.dateStart, recurrence: entry.recurrence };

  const [initial] = useState(() => {
    const now = new Date();
    const timing = reminder?.timing ?? defaultReminderTiming(schedule, now);
    const at =
      timing.kind === 'AT'
        ? utcToLocal(timing.atUtc)
        : { date: addDays(toIsoDate(now), 1), time: REMINDERS.defaultTime };
    return {
      kind: timing.kind,
      daysBefore: timing.kind === 'BEFORE_DATE' ? timing.daysBefore : 0,
      localTime: timing.kind === 'BEFORE_DATE' ? timing.localTime : REMINDERS.defaultTime,
      at,
    };
  });
  const [kind, setKind] = useState<ReminderKind>(initial.kind);
  const [daysBefore, setDaysBefore] = useState(initial.daysBefore);
  const [localTime, setLocalTime] = useState(initial.localTime);
  const [atDate, setAtDate] = useState(initial.at.date);
  const [atTime, setAtTime] = useState(initial.at.time);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Before-the-date needs a date; an existing one stays selectable so its error can explain.
  const offersBeforeDate = entry.dateStart !== null || initial.kind === 'BEFORE_DATE';
  const timing: ReminderTiming =
    kind === 'AT'
      ? { kind: 'AT', atUtc: localDateTimeToUtc(atDate, atTime) }
      : { kind: 'BEFORE_DATE', daysBefore, localTime };
  const next = nextFireAt(timing, schedule, new Date());

  const explainExactAlarms = () =>
    new Promise<boolean>((resolve) =>
      showDialog(
        t('reminders.exact.title'),
        t('reminders.exact.body'),
        [
          { text: t('reminders.exact.notNow'), style: 'cancel', onPress: () => resolve(false) },
          { text: t('reminders.exact.allow'), onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      ),
    );

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (reminder) await reminders.update(reminder.id, timing);
      else await reminders.create(entry.id, timing);
    } catch (caught) {
      setError(errorMessage(caught, t));
      setSaving(false);
      return;
    }
    await askForReminderAccess(notifications, explainExactAlarms);
    // Access may have just been granted; the sync after saving ran without it.
    requestSync();
    router.back();
  };

  const confirmDelete = () =>
    showDialog(t('reminders.delete.title'), t('reminders.delete.body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await reminders.delete(reminder!.id);
            router.back();
          } catch (caught) {
            setError(errorMessage(caught, t));
          }
        },
      },
    ]);

  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="checkmark"
          label={t('common.save')}
          onPress={save}
          disabled={saving}
        />
      }>
      {offersBeforeDate ? (
        <Section label={t('reminders.kind.label')}>
          <OptionGroup
            accessibilityLabel={t('reminders.kind.label')}
            options={REMINDERS.kinds.map((value) => ({
              value,
              label: t(`reminders.kind.${value}`),
            }))}
            value={kind}
            onChange={setKind}
          />
        </Section>
      ) : (
        <Text style={[typography.bodySmall, { color: c.textSecondary }]}>
          {t('reminders.noDateHint')}
        </Text>
      )}

      {kind === 'BEFORE_DATE' ? (
        <>
          <Section label={t('reminders.daysBefore.label')}>
            <OptionGroup
              accessibilityLabel={t('reminders.daysBefore.label')}
              options={REMINDERS.daysBeforeOptions.map((days) => ({
                value: String(days),
                label: daysBeforeLabel(days, t),
              }))}
              value={String(daysBefore)}
              onChange={(value) => setDaysBefore(Number(value))}
            />
          </Section>
          <PickerField
            label={t('reminders.time')}
            icon="time-outline"
            valueText={formatLocalTime(localTime, language)}
            onPick={() =>
              pickDateTime('time', timeOf(localTime), (picked) => setLocalTime(toLocalTime(picked)))
            }
          />
        </>
      ) : (
        <>
          <PickerField
            label={t('reminders.date')}
            icon="calendar-outline"
            valueText={formatDate(atDate, language)}
            onPick={() =>
              pickDateTime('date', localDate(atDate), (picked) => setAtDate(toIsoDate(picked)))
            }
          />
          <PickerField
            label={t('reminders.time')}
            icon="time-outline"
            valueText={formatLocalTime(atTime, language)}
            onPick={() =>
              pickDateTime('time', timeOf(atTime), (picked) => setAtTime(toLocalTime(picked)))
            }
          />
        </>
      )}

      {next ? (
        <Text style={[typography.bodySmall, styles.preview, { color: c.textPrimary }]}>
          {t('reminders.preview', { time: formatMoment(next, language) })}
        </Text>
      ) : null}
      {error ? <InlineMessage message={error} /> : null}

      {reminder ? (
        <Section label={t('common.manage')}>
          <Group>
            <ActionRow
              icon="trash-outline"
              label={t('reminders.delete.action')}
              onPress={confirmDelete}
            />
          </Group>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: {
    fontWeight: '600',
  },
});

import {
  addDays,
  isInstant,
  isLocalTime,
  localDateTimeToUtc,
  nextOccurrence,
  previousOccurrence,
  toIsoDate,
} from './dates';
import type { Entry } from './entries';
import { DomainError } from './errors';

/**
 * Reminder kinds (O-068), stored as these codes:
 * - `AT`: a one-off date and time, stored as a UTC instant (O-032).
 * - `BEFORE_DATE`: on the entry's date or some days before it, at a local `HH:MM` time. It
 *   follows the entry's date, and on a repeating date it repeats with it (O-024).
 */
export const REMINDER_KINDS = ['AT', 'BEFORE_DATE'] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

/** Reminder rules, defined once (O-056, O-068). Validation, screens, and tests read these. */
export const REMINDERS = {
  kinds: REMINDER_KINDS,
  /** Days before the entry's date a before-the-date reminder can fire; 0 is on the day. */
  daysBeforeOptions: [0, 1, 3, 7] as readonly number[],
  /** Time offered for a new before-the-date reminder. */
  defaultTime: '09:00',
  /**
   * Most notifications scheduled with the OS at once, nearest first; reconciliation tops up the
   * rest later. Android keeps a limited number of alarms per app (about 500).
   */
  scheduleCap: 50,
} as const;

/** When a reminder fires; the shape depends on its kind (O-068). */
export type ReminderTiming =
  { kind: 'AT'; atUtc: string } | { kind: 'BEFORE_DATE'; daysBefore: number; localTime: string };

/** A reminder on an entry (DATABASE_DESIGN §3.10, O-032, O-068). */
export type Reminder = {
  id: string;
  entryId: string;
  timing: ReminderTiming;
  /** IANA time zone the reminder was set in; explains the local time it was set for. */
  timeZoneId: string;
  /** The OS scheduled-notification ID, while one is scheduled. */
  notificationId: string | null;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
};

/** The entry fields a reminder's timing depends on. */
export type ReminderSchedule = Pick<Entry, 'dateStart' | 'recurrence'>;

export const isReminderKind = (value: unknown): value is ReminderKind =>
  typeof value === 'string' && (REMINDER_KINDS as readonly string[]).includes(value);

const later = (a: string, b: Date | string) =>
  Date.parse(a) > (typeof b === 'string' ? Date.parse(b) : b.getTime());

/** The instant a before-the-date reminder fires for one occurrence of the entry's date. */
const fireTime = (occurrence: string, daysBefore: number, localTime: string) =>
  localDateTimeToUtc(addDays(occurrence, -daysBefore), localTime);

/**
 * The next instant a reminder fires after `now`, or null when it will not fire again: a past
 * one-off time, a before-the-date reminder on an entry without a date, or one whose only
 * occurrence has passed. Ignores `isEnabled` and archiving; callers decide those.
 */
export function nextFireAt(
  timing: ReminderTiming,
  schedule: ReminderSchedule,
  now: Date,
): string | null {
  if (timing.kind === 'AT') return later(timing.atUtc, now) ? timing.atUtc : null;
  const { dateStart, recurrence } = schedule;
  if (dateStart === null) return null;
  // The first occurrence whose fire day is today or later; if today's time has passed, the next.
  let occurrence = nextOccurrence(
    dateStart,
    recurrence,
    addDays(toIsoDate(now), timing.daysBefore),
  );
  for (let tries = 0; occurrence !== null && tries < 2; tries++) {
    const at = fireTime(occurrence, timing.daysBefore, timing.localTime);
    if (later(at, now)) return at;
    if (recurrence === 'NONE') return null;
    occurrence = nextOccurrence(dateStart, recurrence, addDays(occurrence, 1));
  }
  return null;
}

/**
 * The last instant a reminder fired at or before `now` and not before `since` (its creation),
 * or null (O-071). Derived: the OS delivers notifications while the app may not be running, so
 * no delivery is recorded.
 */
export function lastFiredAt(
  timing: ReminderTiming,
  schedule: ReminderSchedule,
  now: Date,
  since: string,
): string | null {
  const fired = (at: string) => (!later(at, now) && !later(since, at) ? at : null);
  if (timing.kind === 'AT') return fired(timing.atUtc);
  const { dateStart, recurrence } = schedule;
  if (dateStart === null) return null;
  // The last occurrence whose fire day is today or earlier; if today's time is still ahead, the
  // one before it.
  let occurrence = previousOccurrence(
    dateStart,
    recurrence,
    addDays(toIsoDate(now), timing.daysBefore + 1),
  );
  for (let tries = 0; occurrence !== null && tries < 2; tries++) {
    const at = fireTime(occurrence, timing.daysBefore, timing.localTime);
    if (!later(at, now)) return fired(at);
    occurrence = previousOccurrence(dateStart, recurrence, occurrence);
  }
  return null;
}

/**
 * Checks a reminder the user is saving. Throws a `DomainError`:
 * - `invalid-reminder` for an unknown kind, day count, or time, or a malformed instant;
 * - `reminder-needs-date` for a before-the-date reminder on an entry without a date;
 * - `reminder-in-past` when it would never fire.
 * Returns the timing with the instant in canonical form.
 */
export function validateReminder(
  timing: ReminderTiming,
  schedule: ReminderSchedule,
  now: Date,
): ReminderTiming {
  let checked: ReminderTiming;
  if (timing.kind === 'AT') {
    if (!isInstant(timing.atUtc)) throw new DomainError('invalid-reminder');
    checked = { kind: 'AT', atUtc: new Date(timing.atUtc).toISOString() };
  } else if (timing.kind === 'BEFORE_DATE') {
    if (
      !REMINDERS.daysBeforeOptions.includes(timing.daysBefore) ||
      !isLocalTime(timing.localTime)
    ) {
      throw new DomainError('invalid-reminder');
    }
    if (schedule.dateStart === null) throw new DomainError('reminder-needs-date');
    checked = { kind: 'BEFORE_DATE', daysBefore: timing.daysBefore, localTime: timing.localTime };
  } else {
    throw new DomainError('invalid-reminder');
  }
  if (nextFireAt(checked, schedule, now) === null) throw new DomainError('reminder-in-past');
  return checked;
}

/**
 * The timing a new reminder form starts with: on the entry's date at the default time when that
 * is still ahead, otherwise tomorrow at the default time.
 */
export function defaultReminderTiming(schedule: ReminderSchedule, now: Date): ReminderTiming {
  const onTheDay: ReminderTiming = {
    kind: 'BEFORE_DATE',
    daysBefore: 0,
    localTime: REMINDERS.defaultTime,
  };
  if (nextFireAt(onTheDay, schedule, now) !== null) return onTheDay;
  return {
    kind: 'AT',
    atUtc: localDateTimeToUtc(addDays(toIsoDate(now), 1), REMINDERS.defaultTime),
  };
}

/**
 * Where a reminder stands (O-071), derived from its timing and the entry's date:
 * - `upcoming`: it fires again at `nextAt`; a repeating one may also have fired (`lastAt`);
 * - `sent`: its time has passed and it fired at `lastAt`; shown under "Sent";
 * - `needs-date`: a before-the-date reminder on an entry without a date; it waits for one;
 * - `passed`: it will not fire again and did not fire since it was set (the entry's date moved
 *   into the past).
 * `isEnabled` and archiving are not considered; screens show those separately.
 */
export type ReminderState =
  | { kind: 'upcoming'; nextAt: string; lastAt: string | null }
  | { kind: 'sent'; lastAt: string }
  | { kind: 'needs-date' }
  | { kind: 'passed' };

export function reminderState(
  reminder: Pick<Reminder, 'timing' | 'createdAt'>,
  schedule: ReminderSchedule,
  now: Date,
): ReminderState {
  const { timing } = reminder;
  if (timing.kind === 'BEFORE_DATE' && schedule.dateStart === null) return { kind: 'needs-date' };
  const nextAt = nextFireAt(timing, schedule, now);
  const lastAt = lastFiredAt(timing, schedule, now, reminder.createdAt);
  if (nextAt !== null) return { kind: 'upcoming', nextAt, lastAt };
  return lastAt !== null ? { kind: 'sent', lastAt } : { kind: 'passed' };
}

/** A reminder that should have a notification scheduled, and when it fires. */
export type DueReminder<T extends { reminder: Reminder; schedule: ReminderSchedule }> = T & {
  fireAt: string;
};

/**
 * The reminders whose time has passed, with the last time they were due. The OS may still have to
 * deliver these: without exact alarms, Android can be late (O-069).
 */
export function selectPassed<T extends { reminder: Reminder; schedule: ReminderSchedule }>(
  items: readonly T[],
  now: Date,
): DueReminder<T>[] {
  return items.flatMap((item) => {
    const { timing, createdAt } = item.reminder;
    const fireAt = lastFiredAt(timing, item.schedule, now, createdAt);
    return fireAt === null ? [] : [{ ...item, fireAt }];
  });
}

/**
 * The reminders to schedule with the OS: those that fire after `now`, nearest first, at most
 * `REMINDERS.scheduleCap`. Reconciliation tops up the rest as these fire.
 */
export function selectDue<T extends { reminder: Reminder; schedule: ReminderSchedule }>(
  items: readonly T[],
  now: Date,
  cap: number = REMINDERS.scheduleCap,
): DueReminder<T>[] {
  return items
    .flatMap((item) => {
      const fireAt = nextFireAt(item.reminder.timing, item.schedule, now);
      return fireAt === null ? [] : [{ ...item, fireAt }];
    })
    .sort(
      (a, b) =>
        Date.parse(a.fireAt) - Date.parse(b.fireAt) ||
        (a.reminder.id < b.reminder.id ? -1 : a.reminder.id > b.reminder.id ? 1 : 0),
    )
    .slice(0, cap);
}

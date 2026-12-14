import { localDateTimeToUtc } from '../dates';
import { DomainError } from '../errors';
import {
  defaultReminderTiming,
  lastFiredAt,
  nextFireAt,
  REMINDERS,
  reminderState,
  selectDue,
  type Reminder,
  validateReminder,
  type ReminderSchedule,
  type ReminderTiming,
} from '../reminders';

/** Local times, so the tests hold in any time zone. */
const at = (day: string, time: string) => localDateTimeToUtc(day, time);
const NOW = new Date(at('2026-12-14', '12:00'));

const undated: ReminderSchedule = { dateStart: null, recurrence: 'NONE' };
const dated = (dateStart: string, recurrence: ReminderSchedule['recurrence'] = 'NONE') => ({
  dateStart,
  recurrence,
});
const before = (daysBefore: number, localTime = '09:00'): ReminderTiming => ({
  kind: 'BEFORE_DATE',
  daysBefore,
  localTime,
});
const atTime = (atUtc: string): ReminderTiming => ({ kind: 'AT', atUtc });

const codeOf = (task: () => unknown) => {
  try {
    task();
  } catch (error) {
    return error instanceof DomainError ? error.code : error;
  }
  return null;
};

describe('reminder rules (O-068)', () => {
  it('offers on the day, 1, 3, and 7 days before, at 09:00 by default', () => {
    expect(REMINDERS.kinds).toEqual(['AT', 'BEFORE_DATE']);
    expect(REMINDERS.daysBeforeOptions).toEqual([0, 1, 3, 7]);
    expect(REMINDERS.defaultTime).toBe('09:00');
  });
});

describe('nextFireAt', () => {
  it('fires a one-off time once, while it is ahead', () => {
    const later = at('2026-12-14', '18:00');
    expect(nextFireAt(atTime(later), undated, NOW)).toBe(later);
    expect(nextFireAt(atTime(at('2026-12-14', '11:59')), undated, NOW)).toBeNull();
  });

  it('fires before a one-off date at the local time', () => {
    expect(nextFireAt(before(1), dated('2026-12-20'), NOW)).toBe(at('2026-12-19', '09:00'));
    expect(nextFireAt(before(0, '18:30'), dated('2026-12-14'), NOW)).toBe(
      at('2026-12-14', '18:30'),
    );
    // Today's 09:00 has passed, and the date does not repeat.
    expect(nextFireAt(before(0), dated('2026-12-14'), NOW)).toBeNull();
    expect(nextFireAt(before(7), dated('2026-12-16'), NOW)).toBeNull();
  });

  it('needs a date for a before-the-date reminder', () => {
    expect(nextFireAt(before(1), undated, NOW)).toBeNull();
  });

  it('moves a repeating reminder to the next occurrence once today has passed', () => {
    // A yearly birthday on 14 December: today's 09:00 is gone, so next year.
    expect(nextFireAt(before(0), dated('1990-12-14', 'YEARLY'), NOW)).toBe(
      at('2027-12-14', '09:00'),
    );
    // Same birthday, reminder at 18:00 today.
    expect(nextFireAt(before(0, '18:00'), dated('1990-12-14', 'YEARLY'), NOW)).toBe(
      at('2026-12-14', '18:00'),
    );
    // Weekly on Mondays (14 Dec 2026 is a Monday), a day before: Sunday 20 Dec.
    expect(nextFireAt(before(1), dated('2026-11-02', 'WEEKLY'), NOW)).toBe(
      at('2026-12-20', '09:00'),
    );
  });

  it('follows the month-end rule (O-024)', () => {
    const rent = dated('2026-01-31', 'MONTHLY');
    const feb = new Date(at('2027-02-01', '12:00'));
    expect(nextFireAt(before(3), rent, feb)).toBe(at('2027-02-25', '09:00'));
  });
});

describe('lastFiredAt (O-071)', () => {
  const created = at('2026-01-01', '00:00');

  it('reports a passed one-off time as sent', () => {
    const morning = at('2026-12-14', '08:00');
    expect(lastFiredAt(atTime(morning), undated, NOW, created)).toBe(morning);
    expect(lastFiredAt(atTime(at('2026-12-15', '08:00')), undated, NOW, created)).toBeNull();
  });

  it('gives the last occurrence of a repeating reminder', () => {
    const birthday = dated('1990-12-14', 'YEARLY');
    expect(lastFiredAt(before(0), birthday, NOW, created)).toBe(at('2026-12-14', '09:00'));
    expect(lastFiredAt(before(0, '18:00'), birthday, NOW, '2020-01-01T00:00:00.000Z')).toBe(
      at('2025-12-14', '18:00'),
    );
  });

  it('never reports a time before the reminder existed', () => {
    const birthday = dated('1990-12-14', 'YEARLY');
    expect(lastFiredAt(before(0, '18:00'), birthday, NOW, created)).toBeNull();
    expect(lastFiredAt(before(1), dated('2026-12-20'), NOW, created)).toBeNull();
  });
});

describe('validateReminder', () => {
  it('accepts valid reminders and canonicalizes the instant', () => {
    const later = new Date(at('2026-12-15', '10:00'));
    const offset = later.toISOString().replace('.000Z', 'Z');
    expect(validateReminder(atTime(offset), undated, NOW)).toEqual(atTime(later.toISOString()));
    expect(validateReminder(before(3), dated('2026-12-31'), NOW)).toEqual(before(3));
  });

  it('rejects unknown kinds, day counts, times, and instants', () => {
    const bad = [
      { kind: 'SOON' } as unknown as ReminderTiming,
      before(2),
      before(1, '9:00'),
      before(1, '24:00'),
      atTime('tomorrow'),
    ];
    for (const timing of bad) {
      expect(codeOf(() => validateReminder(timing, dated('2026-12-31'), NOW))).toBe(
        'invalid-reminder',
      );
    }
  });

  it('needs a date for a before-the-date reminder', () => {
    expect(codeOf(() => validateReminder(before(1), undated, NOW))).toBe('reminder-needs-date');
  });

  it('refuses reminders that would never fire', () => {
    expect(codeOf(() => validateReminder(atTime(at('2026-12-14', '11:00')), undated, NOW))).toBe(
      'reminder-in-past',
    );
    expect(codeOf(() => validateReminder(before(7), dated('2026-12-16'), NOW))).toBe(
      'reminder-in-past',
    );
    // A repeating date always has a next time.
    expect(validateReminder(before(7), dated('2025-12-16', 'YEARLY'), NOW)).toEqual(before(7));
  });
});

describe('selectDue', () => {
  const reminder = (id: string, timing: ReminderTiming): Reminder => ({
    id,
    entryId: 'e',
    timing,
    timeZoneId: 'Europe/Istanbul',
    notificationId: null,
    isEnabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });

  it('keeps reminders that fire later, nearest first, up to the cap', () => {
    const items = [
      { reminder: reminder('c', atTime(at('2026-12-20', '10:00'))), schedule: undated },
      { reminder: reminder('past', atTime(at('2026-12-13', '10:00'))), schedule: undated },
      { reminder: reminder('b', before(1)), schedule: dated('2026-12-16') },
      { reminder: reminder('a', atTime(at('2026-12-15', '09:00'))), schedule: undated },
      { reminder: reminder('none', before(1)), schedule: undated },
    ];

    expect(selectDue(items, NOW).map((d) => [d.reminder.id, d.fireAt])).toEqual([
      ['a', at('2026-12-15', '09:00')],
      ['b', at('2026-12-15', '09:00')],
      ['c', at('2026-12-20', '10:00')],
    ]);
    expect(selectDue(items, NOW, 2).map((d) => d.reminder.id)).toEqual(['a', 'b']);
    expect(REMINDERS.scheduleCap).toBe(50);
  });
});

describe('new reminder defaults', () => {
  it('starts on the entry date at the default time while that is ahead', () => {
    expect(defaultReminderTiming(dated('2026-12-20'), NOW)).toEqual(before(0));
  });

  it('starts tomorrow at the default time when the entry has no date ahead', () => {
    const tomorrow = atTime(at('2026-12-15', '09:00'));
    expect(defaultReminderTiming(undated, NOW)).toEqual(tomorrow);
    expect(defaultReminderTiming(dated('2026-12-01'), NOW)).toEqual(tomorrow);
    // Today's 09:00 has passed at noon.
    expect(defaultReminderTiming(dated('2026-12-14'), NOW)).toEqual(tomorrow);
  });

  it('follows a repeating date to its next occurrence', () => {
    expect(defaultReminderTiming(dated('2020-12-20', 'YEARLY'), NOW)).toEqual(before(0));
  });
});

describe('reminder state (O-071)', () => {
  const created = (createdAt: string) => ({ createdAt });

  it('is upcoming with its next time, and a repeating one also has its last', () => {
    expect(
      reminderState(
        { timing: before(1), ...created(at('2026-12-01', '00:00')) },
        dated('2026-12-20'),
        NOW,
      ),
    ).toEqual({ kind: 'upcoming', nextAt: at('2026-12-19', '09:00'), lastAt: null });
    expect(
      reminderState(
        { timing: before(0), ...created(at('2026-01-01', '00:00')) },
        dated('2026-11-14', 'MONTHLY'),
        NOW,
      ),
    ).toEqual({
      kind: 'upcoming',
      nextAt: at('2027-01-14', '09:00'),
      lastAt: at('2026-12-14', '09:00'),
    });
  });

  it('is sent once a one-off time has passed', () => {
    const sentAt = at('2026-12-10', '08:00');
    expect(
      reminderState(
        { timing: atTime(sentAt), ...created(at('2026-12-01', '00:00')) },
        undated,
        NOW,
      ),
    ).toEqual({ kind: 'sent', lastAt: sentAt });
  });

  it('needs a date when a before-the-date reminder has none', () => {
    expect(
      reminderState({ timing: before(3), ...created(at('2026-12-01', '00:00')) }, undated, NOW),
    ).toEqual({ kind: 'needs-date' });
  });

  it('has passed when the date moved before the reminder was set', () => {
    expect(
      reminderState(
        { timing: before(0), ...created(at('2026-12-12', '00:00')) },
        dated('2026-12-01'),
        NOW,
      ),
    ).toEqual({ kind: 'passed' });
  });
});

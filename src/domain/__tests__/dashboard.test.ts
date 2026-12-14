import {
  DASHBOARD,
  isDashboardSection,
  pendingStatuses,
  selectUpcoming,
  upcomingDay,
  upcomingWindowEnd,
} from '../dashboard';
import { addDays, localDateTimeToUtc } from '../dates';
import type { Entry } from '../entries';
import { TEMPLATE_RULES } from '../entry-templates';

const TODAY = '2026-12-10';

let seq = 0;
const entry = (fields: Partial<Entry>): Entry => ({
  id: `id-${seq++}`,
  placement: { kind: 'assigned', collectionId: 'c', categoryId: 'k' },
  title: 'Entry',
  description: null,
  status: null,
  priority: null,
  dateStart: null,
  dateEnd: null,
  startsAtUtc: null,
  endsAtUtc: null,
  recurrence: 'NONE',
  priceMinor: null,
  currencyCode: null,
  locationText: null,
  isPinned: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  archivedAt: null,
  completedAt: null,
  ...fields,
});

describe('dashboard rules (O-067)', () => {
  it('derives pending statuses from the template rules', () => {
    expect(pendingStatuses()).toEqual(['TODO', 'IN_PROGRESS', 'SAVED', 'PLANNED', 'IDEA']);
    for (const rule of Object.values(TEMPLATE_RULES)) {
      for (const done of rule.doneStatuses) expect(pendingStatuses()).not.toContain(done);
    }
    expect(pendingStatuses()).not.toContain('CANCELLED');
  });

  it('knows its sections', () => {
    expect(DASHBOARD.sections).toEqual(['upcoming', 'pending', 'pinned', 'recent']);
    expect(isDashboardSection('pinned')).toBe(true);
    expect(isDashboardSection('inbox')).toBe(false);
    expect(isDashboardSection(undefined)).toBe(false);
  });

  it('covers today through 14 days ahead', () => {
    expect(upcomingWindowEnd(TODAY)).toBe('2026-12-24');
    expect(addDays('2026-12-25', 7)).toBe('2027-01-01');
  });
});

describe('upcomingDay', () => {
  it('ignores undated entries and past one-off dates', () => {
    expect(upcomingDay(entry({}), TODAY)).toBeNull();
    expect(upcomingDay(entry({ dateStart: '2026-12-09' }), TODAY)).toBeNull();
    expect(upcomingDay(entry({ dateStart: TODAY }), TODAY)).toBe(TODAY);
  });

  it('uses the next occurrence of a repeating date, with the O-024 month-end rule', () => {
    const birthday = entry({ dateStart: '1990-12-31', recurrence: 'YEARLY' });
    expect(upcomingDay(birthday, '2027-01-01')).toBe('2027-12-31');
    expect(upcomingDay(birthday, TODAY)).toBe('2026-12-31');
    const rent = entry({ dateStart: '2026-01-31', recurrence: 'MONTHLY' });
    expect(upcomingDay(rent, '2027-02-01')).toBe('2027-02-28');
  });

  it('puts a range that covers today on today', () => {
    expect(upcomingDay(entry({ dateStart: '2026-12-08', dateEnd: '2026-12-12' }), TODAY)).toBe(
      TODAY,
    );
    expect(
      upcomingDay(entry({ dateStart: '2026-12-01', dateEnd: '2026-12-09' }), TODAY),
    ).toBeNull();
  });

  it('puts a timed entry on the local day of its start', () => {
    const lateTonight = localDateTimeToUtc(TODAY, '23:45');
    expect(upcomingDay(entry({ dateStart: TODAY, startsAtUtc: lateTonight }), TODAY)).toBe(TODAY);
    const earlyTomorrow = localDateTimeToUtc('2026-12-11', '00:15');
    expect(upcomingDay(entry({ dateStart: '2026-12-11', startsAtUtc: earlyTomorrow }), TODAY)).toBe(
      '2026-12-11',
    );
    const yesterday = localDateTimeToUtc('2026-12-09', '23:59');
    expect(
      upcomingDay(entry({ dateStart: '2026-12-09', startsAtUtc: yesterday }), TODAY),
    ).toBeNull();
  });

  it('puts a timed range that covers today on today', () => {
    const conference = entry({
      dateStart: '2026-12-08',
      dateEnd: '2026-12-12',
      startsAtUtc: localDateTimeToUtc('2026-12-08', '10:00'),
      endsAtUtc: localDateTimeToUtc('2026-12-12', '18:00'),
    });
    expect(upcomingDay(conference, TODAY)).toBe(TODAY);
    const endsTonight = entry({
      dateStart: '2026-12-09',
      dateEnd: TODAY,
      startsAtUtc: localDateTimeToUtc('2026-12-09', '20:00'),
      endsAtUtc: localDateTimeToUtc(TODAY, '02:00'),
    });
    expect(upcomingDay(endsTonight, TODAY)).toBe(TODAY);
    const endedYesterday = entry({
      dateStart: '2026-12-07',
      dateEnd: '2026-12-09',
      startsAtUtc: localDateTimeToUtc('2026-12-07', '10:00'),
      endsAtUtc: localDateTimeToUtc('2026-12-09', '23:59'),
    });
    expect(upcomingDay(endedYesterday, TODAY)).toBeNull();
  });

  it('uses the end date of a timed range without an end time', () => {
    const startsTimed = (dateEnd: string) =>
      entry({
        dateStart: '2026-12-08',
        dateEnd,
        startsAtUtc: localDateTimeToUtc('2026-12-08', '09:00'),
      });
    expect(upcomingDay(startsTimed('2026-12-11'), TODAY)).toBe(TODAY);
    expect(upcomingDay(startsTimed('2026-12-09'), TODAY)).toBeNull();
  });

  it('leaves out done and cancelled entries', () => {
    expect(upcomingDay(entry({ dateStart: TODAY, status: 'COMPLETED' }), TODAY)).toBeNull();
    expect(upcomingDay(entry({ dateStart: TODAY, status: 'CANCELLED' }), TODAY)).toBeNull();
    expect(upcomingDay(entry({ dateStart: TODAY, status: 'PURCHASED' }), TODAY)).toBeNull();
    expect(upcomingDay(entry({ dateStart: TODAY, status: 'PLANNED' }), TODAY)).toBe(TODAY);
  });
});

describe('selectUpcoming', () => {
  it('keeps the window edges and sorts soonest first', () => {
    const lastDay = entry({ title: 'Day 14', dateStart: '2026-12-24' });
    const tooLate = entry({ title: 'Day 15', dateStart: '2026-12-25' });
    const timed = entry({
      title: 'Timed today',
      dateStart: TODAY,
      startsAtUtc: localDateTimeToUtc(TODAY, '09:00'),
    });
    const allDayB = entry({ title: 'B all day', dateStart: TODAY });
    const allDayA = entry({ title: 'A all day', dateStart: TODAY });
    const weekly = entry({ title: 'Weekly', dateStart: '2026-12-03', recurrence: 'WEEKLY' });

    const result = selectUpcoming([lastDay, tooLate, timed, allDayB, allDayA, weekly], TODAY);
    expect(result.map((item) => [item.entry.title, item.day])).toEqual([
      ['A all day', TODAY],
      ['B all day', TODAY],
      ['Weekly', TODAY],
      ['Timed today', TODAY],
      ['Day 14', '2026-12-24'],
    ]);
  });
});

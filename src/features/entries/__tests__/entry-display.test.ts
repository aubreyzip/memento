import type { Entry } from '@/domain/entries';
import { INBOX } from '@/domain/entry-placement';
import { createI18n, translatorFor } from '@/localization/i18n';

import { entryDetailItems, taskCompletion } from '../entry-display';

const t = translatorFor(createI18n(), 'en');

const entry = (overrides: Partial<Entry> = {}): Entry => ({
  id: 'e1',
  placement: INBOX,
  title: 'Synthetic',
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
  createdAt: '2099-01-01T00:00:00.000Z',
  updatedAt: '2099-01-01T00:00:00.000Z',
  archivedAt: null,
  completedAt: null,
  ...overrides,
});

describe('taskCompletion (list checkbox)', () => {
  it('offers completion only for TASK entries', () => {
    expect(taskCompletion(entry({ status: 'SAVED' }), 'WISHLIST')).toBeNull();
    expect(taskCompletion(entry({ status: 'IDEA' }), 'EVENT')).toBeNull();
    expect(taskCompletion(entry(), null)).toBeNull();
  });

  it('completes an open task and reopens a completed one as To do', () => {
    expect(taskCompletion(entry({ status: 'TODO' }), 'TASK')).toEqual({
      done: false,
      next: 'COMPLETED',
    });
    expect(taskCompletion(entry({ status: 'IN_PROGRESS' }), 'TASK')).toEqual({
      done: false,
      next: 'COMPLETED',
    });
    expect(taskCompletion(entry({ status: 'COMPLETED' }), 'TASK')).toEqual({
      done: true,
      next: 'TODO',
    });
  });
});

describe('entryDetailItems', () => {
  it('lists stored values as labeled rows, dates first', () => {
    const items = entryDetailItems(
      entry({
        priority: 'HIGH',
        dateStart: '2099-01-31',
        recurrence: 'MONTHLY',
        priceMinor: 1250,
        currencyCode: 'EUR',
        locationText: 'Synthetic hall',
      }),
      'TASK',
      t,
      'en',
      '2099-01-01',
    );

    expect(items.map((item) => [item.key, item.label, item.value])).toEqual([
      ['date', 'Due date', 'Jan 31, 2099'],
      ['repeats', 'Repeats', 'Monthly'],
      ['next', 'Next', 'Jan 31, 2099'],
      ['priority', 'Priority', 'High'],
      ['price', 'Price', '€12.50'],
      ['location', 'Location', 'Synthetic hall'],
    ]);
  });

  it('is empty when nothing is stored', () => {
    expect(entryDetailItems(entry(), null, t, 'en', '2099-01-01')).toEqual([]);
  });
});

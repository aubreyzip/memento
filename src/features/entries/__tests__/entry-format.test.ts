import { formatDate, formatLocalTime } from '../entry-format';

describe('calendar dates and local times', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows the stored day and time', () => {
    expect(formatDate('1990-12-20', 'en')).toBe('Dec 20, 1990');
    expect(formatDate('1990-12-20', 'tr')).toBe('20 Ara 1990');
    expect(formatLocalTime('09:00', 'tr')).toBe('09:00');
    expect(formatLocalTime('00:05', 'tr')).toBe('00:05');
    expect(formatLocalTime('23:55', 'tr')).toBe('23:55');
  });

  // Node's `Date` and `Intl` agree on past UTC offsets, so the wrong hour seen on Android cannot
  // happen here; formatting in UTC is what keeps the device's offsets out of it.
  it('does not depend on the time zone of the device', () => {
    const format = jest.spyOn(Intl, 'DateTimeFormat');
    formatDate('1990-12-20', 'en');
    formatLocalTime('09:00', 'en');
    expect(format).toHaveBeenCalledTimes(2);
    for (const [, options] of format.mock.calls) expect(options).toMatchObject({ timeZone: 'UTC' });
  });
});

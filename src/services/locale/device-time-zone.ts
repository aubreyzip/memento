import { getCalendars } from 'expo-localization';

/**
 * The device's IANA time zone (for example `Europe/Istanbul`), recorded with reminders
 * (DATABASE_DESIGN §7). Falls back to the JavaScript runtime's zone, then to `UTC`.
 */
export function deviceTimeZone(): string {
  try {
    const zone = getCalendars()[0]?.timeZone;
    if (zone) return zone;
  } catch {
    // Not available; use the runtime's zone below.
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

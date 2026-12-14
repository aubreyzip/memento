import { useLocalSearchParams } from 'expo-router';

import { ReminderFormScreen } from '@/features/reminders/reminder-form-screen';

/** `/entry/<id>/reminder` adds a reminder; `?reminder=<id>` edits that one. */
export default function ReminderRoute() {
  const { id, reminder } = useLocalSearchParams<{ id: string; reminder?: string }>();
  return <ReminderFormScreen entryId={id} reminderId={reminder} />;
}

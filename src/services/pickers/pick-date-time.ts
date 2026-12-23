import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

/**
 * Opens the Android date or time dialog (O-058) and reports the chosen value; dismissing the
 * dialog reports nothing.
 */
export function pickDateTime(
  mode: 'date' | 'time',
  initial: Date,
  onPicked: (value: Date) => void,
) {
  DateTimePickerAndroid.open({
    value: initial,
    mode,
    onChange: (event, value) => {
      if (event.type === 'set' && value) onPicked(value);
    },
  });
}

/** Closes an open date or time dialog; nothing happens when there is none. */
export function dismissDateTimePickers() {
  for (const mode of ['date', 'time'] as const) {
    DateTimePickerAndroid.dismiss(mode).catch(() => {});
  }
}

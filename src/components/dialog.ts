import { Alert, type AlertButton, type AlertOptions } from 'react-native';

/** The dialog on screen, if any. */
let open: symbol | null = null;

/**
 * A native confirmation dialog. Use this instead of `Alert.alert`: native dialogs sit above the
 * lock screen, so app lock must be able to close them (O-013).
 */
export function showDialog(
  title: string,
  message: string,
  buttons: AlertButton[],
  options?: AlertOptions,
): void {
  const id = Symbol();
  open = id;
  Alert.alert(
    title,
    message,
    buttons.map((button) => ({
      ...button,
      onPress: () => {
        // Replaced by the lock: the choice behind it no longer counts.
        if (open !== id) return options?.onDismiss?.();
        open = null;
        return button.onPress?.();
      },
    })),
    {
      ...options,
      onDismiss: () => {
        if (open === id) open = null;
        options?.onDismiss?.();
      },
    },
  );
}

/**
 * Puts a neutral message in the place of an open dialog, whose buttons then do nothing. React
 * Native cannot just close a dialog, but it closes the open one when the next is shown.
 */
export function replaceOpenDialog(title: string, message: string, button: string): void {
  if (open === null) return;
  open = null;
  Alert.alert(title, message, [{ text: button }], { cancelable: true });
}

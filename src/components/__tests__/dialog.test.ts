import { Alert } from 'react-native';

import { replaceOpenDialog, showDialog } from '../dialog';

describe('dialogs that app lock can close (O-013)', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  beforeEach(() => alert.mockClear());

  it('does nothing when no dialog is open', () => {
    replaceOpenDialog('Locked', 'Closed', 'Close');
    showDialog('Delete?', 'Synthetic', [{ text: 'Delete', onPress: jest.fn() }]);
    alert.mock.calls[0][2]?.[0].onPress?.();
    replaceOpenDialog('Locked', 'Closed', 'Close');
    showDialog('Delete?', 'Synthetic', []);
    alert.mock.calls[1][3]?.onDismiss?.();
    replaceOpenDialog('Locked', 'Closed', 'Close');
    expect(alert).toHaveBeenCalledTimes(2);
  });

  it('a replaced dialog can no longer act; it counts as dismissed', () => {
    const onPress = jest.fn();
    const onDismiss = jest.fn();
    showDialog('Delete?', 'Synthetic', [{ text: 'Delete', onPress }], { onDismiss });
    replaceOpenDialog('Locked', 'Closed', 'Close');
    expect(alert.mock.calls[1].slice(0, 2)).toEqual(['Locked', 'Closed']);
    alert.mock.calls[0][2]?.[0].onPress?.();
    expect(onPress).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

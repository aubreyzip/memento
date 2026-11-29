import { usePreventRemove } from 'expo-router';
import { Alert } from 'react-native';

import { useTranslation } from '@/localization/localization-provider';

/**
 * Asks before leaving a form with unsaved input (Back, the header arrow, or a gesture), so typed
 * text is never lost silently. Call `allowLeave()` just before navigating away after a save.
 */
export function useDiscardGuard(dirty: boolean) {
  const { t } = useTranslation();
  const disablePrevention = usePreventRemove(dirty, ({ repeat }) => {
    Alert.alert(t('common.discard.title'), t('common.discard.body'), [
      { text: t('common.discard.keep'), style: 'cancel' },
      { text: t('common.discard.confirm'), style: 'destructive', onPress: repeat },
    ]);
  });

  return { allowLeave: disablePrevention };
}

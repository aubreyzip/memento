import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppearance } from '@/design-system/appearance-provider';
import { Icon, type IconName } from '@/design-system/icons';
import { useReducedMotion } from '@/design-system/motion';
import { radius, spacing, TOUCH_TARGET, typography } from '@/design-system/tokens';
import { useTranslation } from '@/localization/localization-provider';

export type SheetAction = {
  label: string;
  icon: IconName;
  onPress: () => void;
  /** Permanent actions are listed last, after a divider, and still ask for confirmation. */
  destructive?: boolean;
};

/**
 * A bottom sheet of less frequent actions (progressive disclosure). Closes on a choice, on the
 * backdrop, and on Back. It slides up only when motion is allowed.
 */
export function ActionSheet({
  visible,
  title,
  actions,
  onClose,
}: {
  visible: boolean;
  title: string;
  actions: readonly SheetAction[];
  onClose: () => void;
}) {
  const { colors: c, scheme } = useAppearance();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const regular = actions.filter((action) => !action.destructive);
  const destructive = actions.filter((action) => action.destructive);

  const row = (action: SheetAction) => (
    <Pressable
      key={action.label}
      accessibilityRole="button"
      accessibilityLabel={action.label}
      onPress={() => {
        onClose();
        action.onPress();
      }}
      android_ripple={{ color: c.highlight }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Icon name={action.icon} color={c.primary} />
      <Text style={[styles.rowLabel, { color: c.textPrimary }]}>{action.label}</Text>
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? 'none' : 'slide'}
      statusBarTranslucent
      onRequestClose={onClose}>
      <View style={styles.container}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={onClose}
          style={[
            StyleSheet.absoluteFill,
            styles.backdrop,
            // A scrim from theme tokens, not a new color: burgundy in light, near-black in dark.
            { backgroundColor: scheme === 'dark' ? c.background : c.textPrimary },
          ]}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: c.background, paddingBottom: insets.bottom + spacing.sm },
          ]}>
          <View style={[styles.handle, { backgroundColor: c.border }]} />
          <Text accessibilityRole="header" style={[styles.title, { color: c.textSecondary }]}>
            {title}
          </Text>
          {regular.map(row)}
          {destructive.length > 0 ? (
            <>
              <View style={[styles.divider, { backgroundColor: c.border }]} />
              {destructive.map(row)}
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    opacity: 0.55,
  },
  sheet: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.sm,
  },
  title: {
    ...typography.caption,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
  },
  row: {
    minHeight: TOUCH_TARGET + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  rowLabel: {
    ...typography.body,
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.xs,
    marginHorizontal: spacing.lg,
  },
});

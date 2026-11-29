import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useTranslation } from '@/localization/localization-provider';

import { Button } from './button';

/** Delay before a spinner appears, so fast loads do not flash one. */
const SPINNER_DELAY_MS = 300;

/** Full-screen loading state: blank for a moment, then a labeled spinner. */
export function LoadingState() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), SPINNER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={[styles.fill, styles.center, { backgroundColor: c.background }]}>
      {visible ? (
        <ActivityIndicator
          size="large"
          color={c.primary}
          accessibilityLabel={t('common.loading')}
        />
      ) : null}
    </View>
  );
}

/** Full-screen load failure, with a way to try again (nothing is changed by a failed read). */
export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <View style={[styles.fill, styles.center, { backgroundColor: c.background }]}>
      <Icon name="cloud-offline-outline" size={40} color={c.primary} />
      <Text
        accessibilityRole="alert"
        style={[styles.title, styles.centerText, { color: c.textPrimary }]}>
        {t('common.loadFailed')}
      </Text>
      <Button icon="refresh" label={t('common.retry')} onPress={onRetry} />
    </View>
  );
}

/**
 * An intentional empty state: an icon, a short title, one sentence, and the next useful action.
 * `compact` fits inside a list section instead of filling the screen.
 */
export function EmptyState({
  icon,
  title,
  body,
  children,
  compact = false,
}: {
  icon: IconName;
  title: string;
  body?: string;
  /** Actions; the first should be the one obvious next step. */
  children?: ReactNode;
  compact?: boolean;
}) {
  const c = useThemeColors();
  return (
    <View
      style={[
        styles.empty,
        compact ? [styles.compact, { backgroundColor: c.surface }] : styles.fillEmpty,
      ]}>
      <Icon name={icon} size={compact ? 28 : 40} color={c.primary} />
      <Text
        accessibilityRole="header"
        style={[styles.title, styles.centerText, { color: c.textPrimary }]}>
        {title}
      </Text>
      {body ? (
        <Text style={[styles.body, styles.centerText, { color: c.textSecondary }]}>{body}</Text>
      ) : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

/** A section heading with an optional quiet action on the right (for example "See all"). */
export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  const c = useThemeColors();
  return (
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={[styles.heading, { color: c.textPrimary }]}>
        {title}
      </Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  centerText: {
    textAlign: 'center',
  },
  title: {
    ...typography.heading,
  },
  body: {
    ...typography.body,
    maxWidth: 360,
  },
  empty: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  fillEmpty: {
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
  },
  compact: {
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  actions: {
    marginTop: spacing.sm,
    gap: spacing.sm,
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 48,
  },
  heading: {
    ...typography.heading,
    flexShrink: 1,
  },
});

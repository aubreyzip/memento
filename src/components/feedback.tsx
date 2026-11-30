import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/design-system/icons';
import { motion, useReducedMotion } from '@/design-system/motion';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * An empty or placeholder state: what belongs here, and the action that fills it. The title is
 * the message itself, so it stays readable as plain text.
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
  children?: ReactNode;
  compact?: boolean;
}) {
  const c = useThemeColors();
  return (
    <View style={[styles.empty, compact && styles.emptyCompact]}>
      <View style={[styles.emptyIcon, { backgroundColor: c.surface }]}>
        <Icon name={icon} size={28} color={c.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>{title}</Text>
      {body ? <Text style={[styles.emptyBody, { color: c.textSecondary }]}>{body}</Text> : null}
      {children ? <View style={styles.emptyActions}>{children}</View> : null}
    </View>
  );
}

/** A message inside a screen: an action that failed, or a state the user should know about. */
export function InlineMessage({
  message,
  tone = 'error',
}: {
  message: string;
  tone?: 'error' | 'notice';
}) {
  const c = useThemeColors();
  const isError = tone === 'error';
  return (
    <View
      style={[
        styles.message,
        { borderColor: c.primary, backgroundColor: isError ? c.background : c.surface },
      ]}>
      <Icon
        name={isError ? 'alert-circle' : 'information-circle-outline'}
        size={20}
        color={c.primary}
      />
      <Text
        accessibilityLiveRegion={isError ? 'polite' : undefined}
        style={[styles.messageText, { color: c.textPrimary }, isError && styles.messageError]}>
        {message}
      </Text>
    </View>
  );
}

/**
 * Shown while a screen's data loads. Nothing appears for the first 300 ms, so fast local loads
 * do not flash a spinner.
 */
export function LoadingView() {
  const c = useThemeColors();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={[styles.loading, { backgroundColor: c.background }]}>
      {visible ? <ActivityIndicator color={c.primary} /> : null}
    </View>
  );
}

/** Fades content in and lifts it a few dp when it first appears; still when motion is reduced. */
export function FadeIn({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduced = useReducedMotion();
  // One Animated.Value for the component's life (state, not a ref, so render may read it).
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: motion.enter,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, progress, reduced]);

  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [
          {
            translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [motion.rise, 0] }),
          },
        ],
      }}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  emptyCompact: {
    paddingVertical: spacing.md,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    ...typography.heading,
    textAlign: 'center',
  },
  emptyBody: {
    ...typography.bodySmall,
    textAlign: 'center',
    maxWidth: 340,
  },
  emptyActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  message: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
  },
  messageText: {
    ...typography.bodySmall,
    flex: 1,
  },
  messageError: {
    fontWeight: '600',
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

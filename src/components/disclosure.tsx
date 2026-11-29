import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/design-system/icons';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { spacing, TOUCH_TARGET, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * Optional details behind one labeled toggle (progressive disclosure). Start it open when its
 * fields already hold values, so nothing stored is hidden. It reports its expanded state.
 */
export function Disclosure({
  label,
  summary,
  initiallyOpen = false,
  children,
}: {
  label: string;
  /** Short text after the label while closed, for example the current choice. */
  summary?: string;
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(initiallyOpen);

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={summary && !open ? `${label}, ${summary}` : label}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          animateNextLayout(reduced);
          setOpen((current) => !current);
        }}
        android_ripple={{ color: c.highlight }}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
        <Icon name={open ? 'chevron-down' : 'chevron-forward'} size={20} color={c.primary} />
        <Text style={[styles.label, { color: c.primary }]}>{label}</Text>
        {summary && !open ? (
          <Text style={[styles.summary, { color: c.textSecondary }]} numberOfLines={1}>
            {summary}
          </Text>
        ) : null}
      </Pressable>
      {open ? <View style={styles.content}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  toggle: {
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    ...typography.label,
  },
  summary: {
    ...typography.caption,
    flex: 1,
  },
  content: {
    gap: spacing.lg,
  },
});

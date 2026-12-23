import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

import { useKeyboardHeight } from './use-keyboard-height';

/** Tab bar height above the system navigation inset. */
export const TAB_BAR_HEIGHT = 68;

/** Room kept under tab screen content so the Quick Add button never covers the last row. */
export const FLOATING_BUTTON_CLEARANCE = 96;

/**
 * A scrolling screen on the cream background. `tab` screens draw their own title (no native
 * header), so they start below the status bar and leave room for the Quick Add button. A
 * `footer` stays visible under the content (a form's Save), above the keyboard and system bar.
 * Android draws the keyboard over the app, so the screen ends where the keyboard begins; the
 * scroll view then keeps the focused field in sight by itself.
 * `dismissKeyboardOnDrag` closes the keyboard when the content is scrolled (a search screen).
 */
export function Screen({
  children,
  tab = false,
  footer,
  dismissKeyboardOnDrag = false,
}: {
  children: ReactNode;
  tab?: boolean;
  footer?: ReactNode;
  dismissKeyboardOnDrag?: boolean;
}) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  // The height is measured from the system bar; a tab screen already ends above the tab bar.
  const covered =
    keyboard === 0 ? 0 : tab ? Math.max(0, keyboard - TAB_BAR_HEIGHT) : keyboard + insets.bottom;

  return (
    <View style={[styles.fill, { backgroundColor: c.background, paddingBottom: covered }]}>
      <ScrollView
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={dismissKeyboardOnDrag ? 'on-drag' : 'none'}
        contentContainerStyle={[
          styles.content,
          tab && { paddingTop: insets.top + spacing.lg, paddingBottom: FLOATING_BUTTON_CLEARANCE },
        ]}>
        {children}
      </ScrollView>
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: c.background,
              borderTopColor: c.border,
              paddingBottom: keyboard > 0 ? spacing.sm + 4 : Math.max(insets.bottom, spacing.md),
            },
          ]}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

/**
 * The large title at the top of a tab screen, set in the display serif. `eyebrow` is a short
 * line above it (for example where an entry lives); `trailing` holds header actions.
 */
export function ScreenHeader({
  title,
  eyebrow,
  subtitle,
  trailing,
  size = 'display',
}: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  trailing?: ReactNode;
  size?: 'display' | 'title';
}) {
  const c = useThemeColors();
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        {eyebrow ? (
          <Text style={[styles.eyebrow, { color: c.textSecondary }]}>{eyebrow}</Text>
        ) : null}
        <Text
          accessibilityRole="header"
          style={[
            size === 'display' ? typography.display : typography.title,
            { color: c.textPrimary },
          ]}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: c.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

/** A labelled part of a screen. The label is a heading, so screen readers can jump between them. */
export function Section({
  label,
  trailing,
  children,
}: {
  label?: string;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const c = useThemeColors();
  return (
    <View style={styles.section}>
      {label || trailing ? (
        <View style={styles.sectionHeader}>
          {label ? (
            <Text
              accessibilityRole="header"
              style={[styles.sectionLabel, { color: c.textSecondary }]}>
              {label}
            </Text>
          ) : (
            <View />
          )}
          {trailing}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/**
 * One peach sheet holding related rows, separated by hairlines: calmer than a card per row.
 * Empty children (null, false) are skipped, so dividers only sit between real rows.
 */
export function Group({ children }: { children: ReactNode }) {
  const c = useThemeColors();
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <View style={[styles.group, { backgroundColor: c.surface }]}>
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? <View style={[styles.divider, { backgroundColor: c.border }]} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    ...typography.label,
  },
  subtitle: {
    ...typography.body,
    marginTop: spacing.xs,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 24,
  },
  sectionLabel: {
    ...typography.label,
    flexShrink: 1,
  },
  group: {
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: spacing.md,
  },
});

import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { Icon } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * Labeled text input with an optional error message shown as text with an icon (not color
 * alone, O-042). The border thickens while focused. `size="large"` is for the main title of a
 * form, where the text itself is the content.
 */
export function TextField({
  label,
  value,
  onChangeText,
  error,
  multiline = false,
  maxLength,
  keyboardType,
  autoCapitalize,
  autoFocus,
  placeholder,
  size = 'regular',
  secret,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string | null;
  multiline?: boolean;
  maxLength?: number;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoFocus?: boolean;
  placeholder?: string;
  size?: 'regular' | 'large';
  /** A password: masked, or shown on request. Either way the keyboard must not learn it. */
  secret?: 'hidden' | 'shown';
}) {
  const c = useThemeColors();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: c.textSecondary }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? undefined}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        maxLength={maxLength}
        keyboardType={secret === 'shown' ? 'visible-password' : keyboardType}
        secureTextEntry={secret === 'hidden'}
        autoComplete={secret ? 'off' : undefined}
        autoCorrect={secret ? false : undefined}
        autoCapitalize={secret ? 'none' : autoCapitalize}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholderTextColor={c.textSecondary}
        cursorColor={c.primary}
        selectionColor={c.highlight}
        style={[
          styles.input,
          size === 'large' && styles.large,
          multiline && styles.multiline,
          { color: c.textPrimary, borderColor: c.primary, backgroundColor: c.surface },
          (focused || error) && styles.emphasized,
        ]}
      />
      {error ? (
        <View style={styles.errorRow}>
          <Icon name="alert-circle" size={16} color={c.primary} />
          <Text accessibilityLiveRegion="polite" style={[styles.error, { color: c.primary }]}>
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: spacing.xs,
    alignSelf: 'stretch',
  },
  label: {
    ...typography.label,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    ...typography.body,
  },
  large: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
    minHeight: 56,
  },
  multiline: {
    minHeight: 104,
    textAlignVertical: 'top',
  },
  emphasized: {
    borderWidth: 2,
    // Keep the text from shifting when the border thickens.
    paddingHorizontal: spacing.md - 1,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  error: {
    ...typography.bodySmall,
    fontWeight: '600',
    flexShrink: 1,
  },
});

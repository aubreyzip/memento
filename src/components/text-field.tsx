import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { radius, spacing, TOUCH_TARGET, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * Labeled text input. The label stays visible above the field (no placeholder-only labels). An
 * error is shown as text under the field, not by color alone (O-042), and announced.
 */
export function TextField({
  label,
  value,
  onChangeText,
  error,
  hint,
  multiline = false,
  maxLength,
  keyboardType,
  autoCapitalize,
  autoFocus,
  returnKeyType,
  onSubmitEditing,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string | null;
  /** A short helper line under the field, shown while there is no error. */
  hint?: string;
  multiline?: boolean;
  maxLength?: number;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoFocus?: boolean;
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: () => void;
}) {
  const c = useThemeColors();

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: c.textPrimary }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        maxLength={maxLength}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoFocus={autoFocus}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        submitBehavior={multiline ? undefined : onSubmitEditing ? 'submit' : undefined}
        placeholderTextColor={c.textSecondary}
        selectionColor={c.primary}
        cursorColor={c.primary}
        style={[
          styles.input,
          multiline && styles.multiline,
          { color: c.textPrimary, borderColor: c.primary, backgroundColor: c.surface },
          error ? styles.inputError : null,
        ]}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.error, { color: c.primary }]}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.hint, { color: c.textSecondary }]}>{hint}</Text>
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
    minHeight: TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    // No lineHeight: on Android it shifts the text inside a TextInput.
    fontSize: typography.body.fontSize,
  },
  multiline: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  inputError: {
    borderWidth: 2,
  },
  error: {
    ...typography.caption,
    fontWeight: '600',
  },
  hint: {
    ...typography.caption,
  },
});

import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { SEARCH } from '@/domain/search';
import { Icon } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useTranslation } from '@/localization/localization-provider';

/**
 * The search box: a magnifier, the text, and a "Clear search" control while there is text. The
 * border thickens while focused, like the other text fields. The return key closes the keyboard;
 * results already follow the typing.
 */
export function SearchField({
  value,
  onChangeText,
}: {
  value: string;
  onChangeText: (text: string) => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.box,
        { borderColor: c.primary, backgroundColor: c.surface },
        focused && styles.focused,
      ]}>
      <Icon name="search-outline" size={20} color={c.textSecondary} />
      <TextInput
        accessibilityLabel={t('search.fieldLabel')}
        value={value}
        onChangeText={onChangeText}
        placeholder={t('search.fieldPlaceholder')}
        placeholderTextColor={c.textSecondary}
        maxLength={SEARCH.maxQueryLength}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        cursorColor={c.primary}
        selectionColor={c.highlight}
        style={[styles.input, { color: c.textPrimary }]}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('search.clear')}
          // The box's border takes 2 dp, so the slop keeps the target at 48 dp.
          hitSlop={1}
          onPress={() => onChangeText('')}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}>
          <Icon name="close-circle" size={20} color={c.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
  },
  focused: {
    borderWidth: 2,
    // Keep the content from shifting when the border thickens.
    paddingLeft: spacing.md - 1,
  },
  input: {
    flex: 1,
    minHeight: 46,
    paddingVertical: spacing.sm,
    ...typography.body,
  },
  clear: {
    width: 48,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});

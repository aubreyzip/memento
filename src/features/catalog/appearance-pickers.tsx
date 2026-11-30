import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconTile } from '@/design-system/icon-tile';
import { ICON_CHOICES, Icon, isIconName, type IconName } from '@/design-system/icons';
import { palette, radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import type { TranslationKey } from '@/localization/i18n';
import { useTranslation } from '@/localization/localization-provider';

/** Readable name for an icon option, e.g. `calendar-number-outline` → "calendar number". */
const iconLabel = (name: IconName) => name.replace(/-outline$/, '').replace(/-/g, ' ');

/**
 * Icon choice (radio group), headed by a live preview of the tile with the chosen accent. `null`
 * means "default", shown with `defaultIcon`. The selected option is filled and reports the
 * selected state, so selection is not shown by color alone.
 */
export function IconPicker({
  value,
  defaultIcon,
  accent,
  onChange,
}: {
  value: string | null;
  defaultIcon: IconName;
  /** The accent currently chosen, for the preview. */
  accent?: string | null;
  onChange: (next: IconName | null) => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const options: { icon: IconName; value: IconName | null; label: string }[] = [
    { icon: defaultIcon, value: null, label: t('catalog.form.defaultIcon') },
    ...ICON_CHOICES.map((icon) => ({ icon, value: icon, label: iconLabel(icon) })),
  ];
  const previewIcon = isIconName(value) ? value : defaultIcon;

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <IconTile icon={previewIcon} accent={accent} size={56} />
        <Text style={[styles.label, { color: c.textSecondary }]}>{t('catalog.form.icon')}</Text>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('catalog.form.icon')}
        style={styles.grid}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value ?? 'default'}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                styles.cell,
                { borderColor: selected ? c.primary : c.border, backgroundColor: c.surface },
                selected && { backgroundColor: c.primary, borderWidth: 2 },
                pressed && styles.pressed,
              ]}>
              <Icon name={option.icon} size={22} color={selected ? c.onPrimary : c.primary} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const ACCENTS: { color: string; label: TranslationKey }[] = [
  { color: palette.burgundy, label: 'catalog.colors.burgundy' },
  { color: palette.coral, label: 'catalog.colors.coral' },
  { color: palette.softCoral, label: 'catalog.colors.softCoral' },
  { color: palette.peach, label: 'catalog.colors.peach' },
];

/** Accent choice from the palette (decorative, O-042); `null` means no accent. */
export function AccentPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const options: { color: string | null; label: string }[] = [
    { color: null, label: t('catalog.colors.none') },
    ...ACCENTS.map(({ color, label }) => ({ color, label: t(label) })),
  ];

  return (
    <View style={styles.block}>
      <Text style={[styles.label, { color: c.textSecondary }]}>{t('catalog.form.color')}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('catalog.form.color')}
        style={styles.grid}>
        {options.map((option) => {
          const selected = option.color === (value?.toUpperCase() ?? null);
          return (
            <Pressable
              key={option.color ?? 'none'}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={() => onChange(option.color)}
              style={({ pressed }) => [
                styles.swatchCell,
                { borderColor: selected ? c.primary : c.background },
                pressed && styles.pressed,
              ]}>
              {option.color ? (
                <View
                  style={[styles.swatch, { backgroundColor: option.color, borderColor: c.border }]}
                />
              ) : (
                <View style={[styles.swatch, styles.none, { borderColor: c.primary }]}>
                  <Icon name="close" size={18} color={c.primary} />
                </View>
              )}
              {selected && (
                <View style={[styles.check, { backgroundColor: c.primary }]}>
                  <Icon name="checkmark" size={14} color={c.onPrimary} />
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  label: {
    ...typography.label,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  cell: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  swatchCell: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  none: {
    borderStyle: 'dashed',
    borderWidth: 1.5,
  },
  check: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

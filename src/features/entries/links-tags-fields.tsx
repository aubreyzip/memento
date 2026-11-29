import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Group, Section } from '@/components/layout';
import { TextField } from '@/components/text-field';
import { foldForSearch } from '@/domain/search';
import { LIMITS } from '@/domain/limits';
import { splitTagInput, validateLinks, validateTagNames } from '@/domain/links-tags';
import { Icon } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { errorMessage } from '@/features/catalog/error-message';
import { useTranslation } from '@/localization/localization-provider';

/**
 * Links and tags apply to every template and to Inbox entries (O-022, O-023), so the form shows
 * them regardless of the category. Values are checked when added, with the same rules the
 * repository applies on save.
 */

function AddRow({
  label,
  buttonLabel,
  onAdd,
  disabled,
  autoCapitalize,
}: {
  label: string;
  buttonLabel: string;
  onAdd: (text: string) => void;
  disabled?: boolean;
  autoCapitalize?: 'none' | 'sentences';
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    try {
      onAdd(draft);
      setDraft('');
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught, t));
    }
  };
  return (
    <View style={styles.addRow}>
      <View style={styles.addInput}>
        <TextField
          label={label}
          value={draft}
          onChangeText={setDraft}
          error={error}
          autoCapitalize={autoCapitalize}
        />
      </View>
      <View style={styles.addButton}>
        <Button
          icon="add"
          label={t('entries.form.add')}
          accessibilityLabel={buttonLabel}
          onPress={add}
          disabled={disabled || draft.trim() === ''}
        />
      </View>
    </View>
  );
}

/** A small round control that removes the item next to it. */
function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
      <Icon name="close-circle" size={22} color={c.textSecondary} />
    </Pressable>
  );
}

export function LinksEditor({
  links,
  onChange,
}: {
  links: readonly string[];
  onChange: (links: string[]) => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <Section label={t('entries.form.links')}>
      {links.length > 0 ? (
        <Group>
          {links.map((url) => (
            <View key={url} style={styles.item}>
              <Icon name="link-outline" size={20} color={c.primary} />
              <Text style={[styles.itemText, { color: c.textPrimary }]} numberOfLines={2}>
                {url}
              </Text>
              <RemoveButton
                label={t('entries.form.removeLink', { url })}
                onPress={() => onChange(links.filter((link) => link !== url))}
              />
            </View>
          ))}
        </Group>
      ) : null}
      <AddRow
        label={t('entries.form.newLink')}
        buttonLabel={t('entries.form.addLink')}
        autoCapitalize="none"
        disabled={links.length >= LIMITS.linksPerEntry}
        onAdd={(text) => onChange(validateLinks([...links, text]))}
      />
    </Section>
  );
}

export function TagsEditor({
  tags,
  onChange,
}: {
  tags: readonly string[];
  onChange: (tags: string[]) => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <Section label={t('entries.form.tags')}>
      {tags.length > 0 ? (
        <View style={styles.chips}>
          {tags.map((name) => (
            <Pressable
              key={foldForSearch(name)}
              accessibilityRole="button"
              accessibilityLabel={t('entries.form.removeTag', { name })}
              hitSlop={4}
              onPress={() => onChange(tags.filter((tag) => tag !== name))}
              style={({ pressed }) => [
                styles.tag,
                { backgroundColor: c.surface },
                pressed && styles.pressed,
              ]}>
              <Text style={[styles.tagText, { color: c.textPrimary }]}>{name}</Text>
              <Icon name="close" size={16} color={c.primary} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <AddRow
        label={t('entries.form.newTags')}
        buttonLabel={t('entries.form.addTags')}
        autoCapitalize="sentences"
        onAdd={(text) => onChange(validateTagNames([...tags, ...splitTagInput(text)]))}
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  item: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    paddingLeft: spacing.md,
  },
  itemText: {
    ...typography.bodySmall,
    flex: 1,
  },
  remove: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tag: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm + 4,
    borderRadius: radius.pill,
  },
  tagText: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  addInput: {
    flex: 1,
  },
  addButton: {
    // Line the button up with the input, below the field label.
    marginTop: 22,
  },
});

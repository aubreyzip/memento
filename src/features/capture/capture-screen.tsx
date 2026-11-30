import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { InlineMessage, LoadingView } from '@/components/feedback';
import { Screen, Section } from '@/components/layout';
import { OptionGroup } from '@/components/option-group';
import { TextField } from '@/components/text-field';
import type { Category, Collection } from '@/domain/catalog';
import { assignedTo, INBOX } from '@/domain/entry-placement';
import { DomainError } from '@/domain/errors';
import { LIMITS } from '@/domain/limits';
import { Icon } from '@/design-system/icons';
import { animateNextLayout, motion, useReducedMotion } from '@/design-system/motion';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { categoryName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

/** The Inbox choice in the destination group; collections use their IDs. */
const INBOX_CHOICE = 'inbox';

/**
 * Quick Capture (UC-05, FR-030): the title is focused at once; a description, a collection, and
 * a category are optional. Without a choice the entry goes to the Inbox, unsorted (B-007).
 */
export function CaptureScreen() {
  const { data } = useCatalogData(async ({ collections, categories }) => ({
    collections: await collections.list({ archived: false }),
    categories: (await categories.listAll()).filter((category) => !category.archivedAt),
  }));

  if (!data) return <LoadingView />;
  return <CaptureForm collections={data.collections} categories={data.categories} />;
}

function CaptureForm({
  collections,
  categories,
}: {
  collections: Collection[];
  categories: Category[];
}) {
  const { t } = useTranslation();
  const { entries } = useCatalogServices();
  const reduced = useReducedMotion();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState(INBOX_CHOICE);
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const reset = () => {
    setTitle('');
    setDescription('');
    setSaved(null);
  };

  const chooseDestination = (next: string) => {
    // The category row appears or disappears with the choice.
    if ((next === INBOX_CHOICE) !== (destination === INBOX_CHOICE)) animateNextLayout(reduced);
    setDestination(next);
  };

  const save = async () => {
    setSaving(true);
    setTitleError(null);
    setFormError(null);
    try {
      const placement = destination === INBOX_CHOICE ? INBOX : assignedTo(destination, categoryId);
      await entries.create({ placement, title, description });
      const collection = collections.find((item) => item.id === destination);
      setSaved(
        collection
          ? t('capture.savedCollection', { name: collection.name })
          : t('capture.savedInbox'),
      );
    } catch (error) {
      const message = errorMessage(error, t);
      if (error instanceof DomainError && error.code.startsWith('title-')) setTitleError(message);
      else setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  if (saved) return <Confirmation message={saved} onAnother={reset} />;

  return (
    <Screen
      footer={
        <>
          <Button variant="quiet" label={t('common.cancel')} onPress={() => router.back()} />
          <Button
            stretch
            variant="filled"
            icon="checkmark"
            label={t('common.save')}
            onPress={save}
            disabled={saving}
          />
        </>
      }>
      <TextField
        size="large"
        autoFocus
        label={t('entries.form.title')}
        placeholder={t('capture.placeholder')}
        value={title}
        onChangeText={setTitle}
        error={titleError}
        maxLength={LIMITS.title}
      />
      <TextField
        label={t('entries.form.description')}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={LIMITS.description}
      />
      {collections.length > 0 ? (
        <Section label={t('capture.destination')}>
          <OptionGroup
            layout="scroll"
            accessibilityLabel={t('capture.destination')}
            options={[
              { value: INBOX_CHOICE, label: t('inbox.title') },
              ...collections.map((collection) => ({
                value: collection.id,
                label: collection.name,
              })),
            ]}
            value={destination}
            onChange={chooseDestination}
          />
        </Section>
      ) : null}
      {destination !== INBOX_CHOICE ? (
        <Section label={t('capture.category')}>
          <OptionGroup
            layout="scroll"
            accessibilityLabel={t('capture.category')}
            options={categories.map((category) => ({
              value: category.id,
              label: categoryName(category, t),
            }))}
            value={categoryId}
            onChange={setCategoryId}
          />
        </Section>
      ) : null}
      {formError ? <InlineMessage message={formError} /> : null}
    </Screen>
  );
}

/** "Saved" with a check that scales in (still when motion is reduced), and what to do next. */
function Confirmation({ message, onAnother }: { message: string; onAnother: () => void }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(0.6));

  useEffect(() => {
    if (reduced) {
      scale.setValue(1);
      return;
    }
    const animation = Animated.timing(scale, {
      toValue: 1,
      duration: motion.enter,
      easing: Easing.out(Easing.back(1.6)),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, scale]);

  return (
    <View style={[styles.confirmation, { backgroundColor: c.background }]}>
      <Animated.View style={[styles.check, { backgroundColor: c.primary, transform: [{ scale }] }]}>
        <Icon name="checkmark" size={36} color={c.onPrimary} />
      </Animated.View>
      <Text
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.confirmationText, { color: c.textPrimary }]}>
        {message}
      </Text>
      <View style={styles.actions}>
        <Button icon="add" label={t('capture.another')} onPress={onAnother} />
        <Button variant="filled" label={t('capture.done')} onPress={() => router.back()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  confirmation: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
  },
  check: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmationText: {
    ...typography.title,
    fontSize: 22,
    lineHeight: 29,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
});

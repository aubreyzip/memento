import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Disclosure } from '@/components/disclosure';
import { OptionGroup } from '@/components/option-group';
import { EmptyState, ErrorState, LoadingState } from '@/components/screen-states';
import { TextField } from '@/components/text-field';
import { useToast } from '@/components/toast';
import { useDiscardGuard } from '@/components/use-discard-guard';
import { DESCRIPTION_MAX_LENGTH, type Collection, type CollectionType } from '@/domain/catalog';
import { DomainError } from '@/domain/errors';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { AccentPicker, IconPicker } from './appearance-pickers';
import { collectionTypeIcon } from './catalog-display';
import { useCatalogData, useCatalogServices } from './catalog-services';
import { errorMessage } from './error-message';

/**
 * Create a collection, or edit one when `id` is given (FR-010, FR-013). Only the name and type
 * are needed; the description, icon, and color are optional and wait behind one toggle (open
 * when any is already set).
 */
export function CollectionFormScreen({ id }: { id?: string }) {
  const { t } = useTranslation();
  const { data, failed, reload } = useCatalogData(async ({ collections, collectionTypes }) => ({
    collection: id ? await collections.get(id) : undefined,
    types: await collectionTypes.listAll(),
  }));

  const title = id ? t('collections.form.editTitle') : t('collections.form.newTitle');
  return (
    <>
      <Stack.Screen options={{ title }} />
      {!data ? (
        failed ? (
          <ErrorState onRetry={reload} />
        ) : (
          <LoadingState />
        )
      ) : id && !data.collection ? (
        <EmptyState icon="help-circle-outline" title={t('errors.not-found')} />
      ) : (
        <CollectionForm collection={data.collection} types={data.types} />
      )}
    </>
  );
}

function CollectionForm({
  collection,
  types,
}: {
  collection: Collection | undefined;
  types: CollectionType[];
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { collections } = useCatalogServices();
  const toast = useToast();

  // Archived types are not offered, except the one this collection already has (O-025).
  const offered = types.filter((type) => !type.archivedAt || type.id === collection?.typeId);
  const [name, setName] = useState(collection?.name ?? '');
  const [typeId, setTypeId] = useState(collection?.typeId ?? offered[0]?.id ?? '');
  const [description, setDescription] = useState(collection?.description ?? '');
  const [icon, setIcon] = useState<string | null>(collection?.iconOverride ?? null);
  const [accent, setAccent] = useState<string | null>(collection?.accentColorOverride ?? null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const guard = useDiscardGuard(touched && !saving);

  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setTouched(true);
      set(value);
    };

  const save = async () => {
    setSaving(true);
    setNameError(null);
    setFormError(null);
    const input = {
      typeId,
      name,
      description,
      iconOverride: icon,
      accentColorOverride: accent,
    };
    try {
      const saved = collection
        ? await collections.update(collection.id, input)
        : await collections.create(input);
      toast.show(
        collection ? t('collections.updatedToast') : t('collections.createdToast', { name }),
      );
      guard.allowLeave();
      if (collection) router.back();
      else router.replace(`/collection/${saved.id}`);
    } catch (error) {
      const message = errorMessage(error, t);
      const isNameError = error instanceof DomainError && error.code.startsWith('name-');
      if (isNameError) setNameError(message);
      else setFormError(message);
      setSaving(false);
    }
  };

  const customized = Boolean(collection?.description || icon || accent);
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Button
              variant="text"
              icon="checkmark"
              label={t('common.save')}
              onPress={save}
              busy={saving}
            />
          ),
        }}
      />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {formError ? (
          <Text accessibilityLiveRegion="polite" style={[styles.error, { color: c.primary }]}>
            {formError}
          </Text>
        ) : null}
        <TextField
          label={t('collections.form.name')}
          value={name}
          onChangeText={edit(setName)}
          error={nameError}
          autoFocus={!collection}
        />
        <View style={styles.group}>
          <Text style={[styles.label, { color: c.textPrimary }]}>{t('collections.form.type')}</Text>
          <OptionGroup
            accessibilityLabel={t('collections.form.type')}
            options={offered.map((type) => ({
              value: type.id,
              label: collectionTypeName(type, t),
            }))}
            value={typeId}
            onChange={edit(setTypeId)}
          />
        </View>
        <Disclosure label={t('collections.form.customize')} initiallyOpen={customized}>
          <TextField
            label={t('collections.form.description')}
            value={description}
            onChangeText={edit(setDescription)}
            multiline
            maxLength={DESCRIPTION_MAX_LENGTH}
          />
          <IconPicker
            value={icon}
            defaultIcon={collectionTypeIcon(types.find((type) => type.id === typeId))}
            onChange={edit(setIcon)}
          />
          <AccentPicker value={accent} onChange={edit(setAccent)} />
        </Disclosure>
        <Button
          variant="filled"
          stretch
          label={t('common.save')}
          accessibilityLabel={t('collections.form.saveBottom')}
          onPress={save}
          busy={saving}
        />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  group: {
    gap: spacing.xs,
  },
  label: {
    ...typography.label,
  },
  error: {
    ...typography.caption,
    fontWeight: '600',
  },
});

import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { Button } from '@/components/button';
import { EmptyState, InlineMessage, LoadingView } from '@/components/feedback';
import { Screen, Section } from '@/components/layout';
import { OptionGroup } from '@/components/option-group';
import { TextField } from '@/components/text-field';
import { DESCRIPTION_MAX_LENGTH, type Collection, type CollectionType } from '@/domain/catalog';
import { DomainError } from '@/domain/errors';
import { collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { AccentPicker, IconPicker } from './appearance-pickers';
import { collectionTypeIcon } from './catalog-display';
import { useCatalogData, useCatalogServices } from './catalog-services';
import { errorMessage } from './error-message';

/** Create a collection, or edit one when `id` is given (FR-010, FR-013). */
export function CollectionFormScreen({ id }: { id?: string }) {
  const { t } = useTranslation();
  const { data } = useCatalogData(async ({ collections, collectionTypes }) => ({
    collection: id ? await collections.get(id) : undefined,
    types: await collectionTypes.listAll(),
  }));

  const title = id ? t('collections.form.editTitle') : t('collections.form.newTitle');
  return (
    <>
      <Stack.Screen options={{ title }} />
      {!data ? (
        <LoadingView />
      ) : id && !data.collection ? (
        <Screen>
          <EmptyState icon="help-circle-outline" title={t('errors.not-found')} />
        </Screen>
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
  const { t } = useTranslation();
  const { collections } = useCatalogServices();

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

  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="checkmark"
          label={t('common.save')}
          onPress={save}
          disabled={saving}
        />
      }>
      <TextField
        size="large"
        autoFocus={!collection}
        label={t('collections.form.name')}
        value={name}
        onChangeText={setName}
        error={nameError}
      />
      <Section label={t('collections.form.type')}>
        <OptionGroup
          accessibilityLabel={t('collections.form.type')}
          options={offered.map((type) => ({ value: type.id, label: collectionTypeName(type, t) }))}
          value={typeId}
          onChange={setTypeId}
        />
      </Section>
      <TextField
        label={t('collections.form.description')}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={DESCRIPTION_MAX_LENGTH}
      />
      <IconPicker
        value={icon}
        defaultIcon={collectionTypeIcon(types.find((type) => type.id === typeId))}
        accent={accent}
        onChange={setIcon}
      />
      <AccentPicker value={accent} onChange={setAccent} />
      {formError ? <InlineMessage message={formError} /> : null}
    </Screen>
  );
}

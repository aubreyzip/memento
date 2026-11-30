import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { Button } from '@/components/button';
import { EmptyState, InlineMessage, LoadingView } from '@/components/feedback';
import { Screen, Section } from '@/components/layout';
import { OptionGroup } from '@/components/option-group';
import { TextField } from '@/components/text-field';
import type { Category } from '@/domain/catalog';
import { resolveStatus, type Entry } from '@/domain/entries';
import { assignedTo } from '@/domain/entry-placement';
import { DomainError } from '@/domain/errors';
import { LIMITS } from '@/domain/limits';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { useDefaultCurrency } from '@/features/settings/currency-setting';
import { categoryName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { decimalSeparator } from './entry-format';
import { initialTemplateValues, toEntryFields } from './entry-form-values';
import { LinksEditor, TagsEditor } from './links-tags-fields';
import { TemplateFields, type TemplateValues } from './template-fields';

/**
 * Create an entry in a collection, or edit one when `id` is given (FR-040 to FR-047). The fields
 * after the category follow its template (O-022). Inbox entries keep their placement here;
 * assigning them is the Inbox flow's job.
 */
export function EntryFormScreen({ id, collectionId }: { id?: string; collectionId?: string }) {
  const { t } = useTranslation();
  const { data } = useCatalogData(async ({ entries, categories }) => ({
    entry: id ? await entries.get(id) : undefined,
    links: id ? (await entries.links(id)).map((link) => link.url) : [],
    tags: id ? (await entries.tags(id)).map((tag) => tag.name) : [],
    categories: await categories.listAll(),
  }));

  const title = id ? t('entries.form.editTitle') : t('entries.form.newTitle');
  const missing = data && (id ? !data.entry : !collectionId);
  return (
    <>
      <Stack.Screen options={{ title }} />
      {!data ? (
        <LoadingView />
      ) : missing ? (
        <Screen>
          <EmptyState icon="help-circle-outline" title={t('errors.not-found')} />
        </Screen>
      ) : (
        <EntryForm
          entry={data.entry}
          initialLinks={data.links}
          initialTags={data.tags}
          collectionId={collectionId}
          categories={data.categories}
        />
      )}
    </>
  );
}

function EntryForm({
  entry,
  initialLinks,
  initialTags,
  collectionId,
  categories,
}: {
  entry: Entry | undefined;
  initialLinks: string[];
  initialTags: string[];
  collectionId: string | undefined;
  categories: Category[];
}) {
  const { t, language } = useTranslation();
  const { entries } = useCatalogServices();
  const { effective: defaultCurrency } = useDefaultCurrency();

  const isInbox = entry?.placement.kind === 'inbox';
  const originalCategoryId =
    entry?.placement.kind === 'assigned' ? entry.placement.categoryId : null;
  // Archived categories are not offered, except the one this entry already has (O-025).
  const offered = categories.filter((cat) => !cat.archivedAt || cat.id === originalCategoryId);
  const templateOf = (categoryId: string | null) =>
    categories.find((cat) => cat.id === categoryId)?.templateKey ?? null;

  const [categoryId, setCategoryId] = useState(originalCategoryId ?? offered[0]?.id ?? '');
  const template = isInbox ? null : templateOf(categoryId);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [description, setDescription] = useState(entry?.description ?? '');
  const [values, setValues] = useState<TemplateValues>(() =>
    initialTemplateValues(entry, template, {
      defaultCurrency,
      decimalSeparator: decimalSeparator(language),
    }),
  );
  const [links, setLinks] = useState(initialLinks);
  const [tags, setTags] = useState(initialTags);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // O-021: another template gets its default status; back to the original restores the status.
  const changeCategory = (next: string) => {
    const nextTemplate = templateOf(next);
    setCategoryId(next);
    if (nextTemplate === template) return;
    setValues((current) => ({
      ...current,
      status:
        entry && nextTemplate === templateOf(originalCategoryId)
          ? entry.status
          : resolveStatus(nextTemplate, undefined),
    }));
  };

  const save = async () => {
    setSaving(true);
    setTitleError(null);
    setFormError(null);
    const placement =
      entry?.placement.kind === 'inbox'
        ? entry.placement
        : assignedTo(
            entry?.placement.kind === 'assigned' ? entry.placement.collectionId : collectionId!,
            categoryId,
          );
    try {
      const input = { ...toEntryFields(values), placement, title, description, links, tags };
      const saved = entry ? await entries.update(entry.id, input) : await entries.create(input);
      if (entry) router.back();
      else router.replace(`/entry/${saved.id}`);
    } catch (error) {
      const message = errorMessage(error, t);
      if (error instanceof DomainError && error.code.startsWith('title-')) setTitleError(message);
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
        // A new entry starts with its title; editing does not pop the keyboard up.
        autoFocus={!entry}
        label={t('entries.form.title')}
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
      {isInbox ? null : (
        <Section label={t('entries.form.category')}>
          <OptionGroup
            layout="scroll"
            accessibilityLabel={t('entries.form.category')}
            options={offered.map((cat) => ({ value: cat.id, label: categoryName(cat, t) }))}
            value={categoryId}
            onChange={changeCategory}
          />
        </Section>
      )}
      {/* Each template field carries its own label, so no extra heading groups them. */}
      <TemplateFields
        template={template}
        values={values}
        onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
      />
      <LinksEditor links={links} onChange={setLinks} />
      <TagsEditor tags={tags} onChange={setTags} />
      {formError ? <InlineMessage message={formError} /> : null}
    </Screen>
  );
}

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
import type { Category } from '@/domain/catalog';
import { resolveStatus, type Entry } from '@/domain/entries';
import { assignedTo } from '@/domain/entry-placement';
import { DomainError } from '@/domain/errors';
import { LIMITS } from '@/domain/limits';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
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
 * Create an entry in a collection, or edit one when `id` is given (FR-040 to FR-047). Order:
 * title, category, the fields its template offers (O-022), description, then links and tags
 * behind "Links and tags" (open when the entry has some). Save sits in the header, above the
 * keyboard. Inbox entries keep their placement here; assigning them is the Inbox flow's job.
 */
export function EntryFormScreen({ id, collectionId }: { id?: string; collectionId?: string }) {
  const { t } = useTranslation();
  const { data, failed, reload } = useCatalogData(async ({ entries, categories }) => ({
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
        failed ? (
          <ErrorState onRetry={reload} />
        ) : (
          <LoadingState />
        )
      ) : missing ? (
        <EmptyState icon="help-circle-outline" title={t('errors.not-found')} />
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
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const { entries } = useCatalogServices();
  const toast = useToast();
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
  const [touched, setTouched] = useState(false);
  const guard = useDiscardGuard(touched && !saving);

  /** Wraps a setter so any edit marks the form as changed (for the discard guard). */
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setTouched(true);
      set(value);
    };

  // O-021: another template gets its default status; back to the original restores the status.
  const changeCategory = (next: string) => {
    const nextTemplate = templateOf(next);
    setTouched(true);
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
      toast.show(entry ? t('entries.updatedToast') : t('entries.createdToast'));
      guard.allowLeave();
      if (entry) router.back();
      // A new entry opens on its own screen, where photos can be added.
      else router.replace(`/entry/${saved.id}`);
    } catch (error) {
      const message = errorMessage(error, t);
      if (error instanceof DomainError && error.code.startsWith('title-')) setTitleError(message);
      else setFormError(message);
      setSaving(false);
    }
  };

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
          label={t('entries.form.title')}
          value={title}
          onChangeText={edit(setTitle)}
          error={titleError}
          maxLength={LIMITS.title}
          autoFocus={!entry}
        />
        {isInbox ? null : (
          <View style={styles.group}>
            <Text style={[styles.label, { color: c.textPrimary }]}>
              {t('entries.form.category')}
            </Text>
            <OptionGroup
              accessibilityLabel={t('entries.form.category')}
              options={offered.map((cat) => ({ value: cat.id, label: categoryName(cat, t) }))}
              value={categoryId}
              onChange={changeCategory}
            />
          </View>
        )}
        <TemplateFields
          template={template}
          values={values}
          onChange={(patch) => {
            setTouched(true);
            setValues((current) => ({ ...current, ...patch }));
          }}
        />
        <TextField
          label={t('entries.form.description')}
          value={description}
          onChangeText={edit(setDescription)}
          multiline
          maxLength={LIMITS.description}
        />
        <Disclosure
          label={t('entries.form.linksAndTags')}
          summary={
            links.length + tags.length > 0
              ? t('entries.form.linksAndTagsCount', { links: links.length, tags: tags.length })
              : undefined
          }
          initiallyOpen={links.length + tags.length > 0}>
          <LinksEditor links={links} onChange={edit(setLinks)} />
          <TagsEditor tags={tags} onChange={edit(setTags)} />
        </Disclosure>
        <Button
          variant="filled"
          stretch
          label={t('common.save')}
          accessibilityLabel={t('entries.form.saveBottom')}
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

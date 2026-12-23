import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { Button } from '@/components/button';
import { showDialog } from '@/components/dialog';
import { EmptyState, InlineMessage, LoadingView } from '@/components/feedback';
import { Group, Screen, Section } from '@/components/layout';
import { OptionGroup } from '@/components/option-group';
import { TextField } from '@/components/text-field';
import {
  TEMPLATE_KEYS,
  type Category,
  type CollectionType,
  type TemplateKey,
} from '@/domain/catalog';
import { DomainError } from '@/domain/errors';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { categoryName, collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { AccentPicker, IconPicker } from './appearance-pickers';
import { categoryIcon, collectionTypeIcon } from './catalog-display';
import type { CatalogKind } from './catalog-screen';
import { useCatalogData, useCatalogServices } from './catalog-services';
import { errorMessage } from './error-message';

type Item = { kind: 'type'; value: CollectionType } | { kind: 'category'; value: Category };

/**
 * Create or edit a collection type or category (FR-012, FR-021, FR-025, FR-027, O-041).
 * Built-ins keep their name; their icon and color can change, and they can be archived.
 */
export function CatalogItemFormScreen({ kind, id }: { kind: CatalogKind; id?: string }) {
  const { t } = useTranslation();
  const { data } = useCatalogData(async ({ collectionTypes, categories }) => {
    if (!id) return { item: undefined };
    const item: Item | undefined =
      kind === 'type'
        ? await collectionTypes.get(id).then((value) => value && { kind, value })
        : await categories.get(id).then((value) => value && { kind, value });
    return { item };
  });

  const title =
    kind === 'type'
      ? t(id ? 'catalog.form.editType' : 'catalog.form.newType')
      : t(id ? 'catalog.form.editCategory' : 'catalog.form.newCategory');

  return (
    <>
      <Stack.Screen options={{ title }} />
      {!data ? (
        <LoadingView />
      ) : id && !data.item ? (
        <Screen>
          <EmptyState icon="help-circle-outline" title={t('errors.not-found')} />
        </Screen>
      ) : (
        <CatalogItemForm kind={kind} item={data.item} />
      )}
    </>
  );
}

function CatalogItemForm({ kind, item }: { kind: CatalogKind; item: Item | undefined }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { collectionTypes, categories } = useCatalogServices();

  const current = item?.value;
  const isSystem = current?.isSystem ?? false;
  const displayName = item
    ? item.kind === 'type'
      ? collectionTypeName(item.value, t)
      : categoryName(item.value, t)
    : '';
  const [name, setName] = useState(current?.name ?? '');
  const [templateKey, setTemplateKey] = useState<TemplateKey>(
    item?.kind === 'category' ? item.value.templateKey : 'NOTE',
  );
  const [icon, setIcon] = useState<string | null>(current?.icon ?? null);
  const [accent, setAccent] = useState<string | null>(
    item?.kind === 'type'
      ? item.value.accentColor
      : item?.kind === 'category'
        ? item.value.color
        : null,
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNameError(null);
    setFormError(null);
    try {
      await action();
    } catch (error) {
      const message = errorMessage(error, t);
      if (error instanceof DomainError && error.code.startsWith('name-')) setNameError(message);
      else setFormError(message);
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      // Built-in names are never sent, so they cannot change (O-041).
      const named = isSystem ? {} : { name };
      if (kind === 'type') {
        const changes = { ...named, icon, accentColor: accent };
        if (current) await collectionTypes.update(current.id, changes);
        else await collectionTypes.create({ name, icon, accentColor: accent });
      } else {
        const changes = { ...named, icon, color: accent };
        if (current) await categories.update(current.id, changes);
        else await categories.create({ name, templateKey, icon, color: accent });
      }
      router.back();
    });

  const repository = kind === 'type' ? collectionTypes : categories;

  const toggleArchived = () =>
    run(async () => {
      if (!current) return;
      await repository.setArchived(current.id, !current.archivedAt);
      router.back();
    });

  const confirmDelete = () => {
    if (!current) return;
    showDialog(
      kind === 'type' ? t('catalog.delete.typeTitle') : t('catalog.delete.categoryTitle'),
      t('catalog.delete.body', { name: displayName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () =>
            run(async () => {
              await repository.delete(current.id);
              router.back();
            }),
        },
      ],
    );
  };

  const defaultIcon = item
    ? item.kind === 'type'
      ? collectionTypeIcon({ ...item.value, icon: null })
      : categoryIcon({ ...item.value, icon: null })
    : kind === 'type'
      ? collectionTypeIcon(undefined)
      : 'pricetag-outline';

  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="checkmark"
          label={t('common.save')}
          onPress={save}
          disabled={busy}
        />
      }>
      {isSystem ? (
        <View style={styles.fixed}>
          <Text style={[typography.label, { color: c.textSecondary }]}>
            {t('catalog.form.name')}
          </Text>
          <Text style={[typography.title, { color: c.textPrimary }]}>{displayName}</Text>
          <Text style={[typography.caption, { color: c.textSecondary }]}>
            {t('catalog.form.builtInName')}
          </Text>
        </View>
      ) : (
        <TextField
          size="large"
          autoFocus={!current}
          label={t('catalog.form.name')}
          value={name}
          onChangeText={setName}
          error={nameError}
        />
      )}

      {kind === 'category' && (
        <Section label={t('catalog.form.template')}>
          {current ? (
            <View style={styles.fixed}>
              <Text style={[typography.body, { color: c.textPrimary }]}>
                {t(`catalog.templates.${templateKey}`)}
              </Text>
              <Text style={[typography.caption, { color: c.textSecondary }]}>
                {t('catalog.form.templateFixed')}
              </Text>
            </View>
          ) : (
            <OptionGroup
              accessibilityLabel={t('catalog.form.template')}
              options={TEMPLATE_KEYS.map((key) => ({
                value: key,
                label: t(`catalog.templates.${key}`),
              }))}
              value={templateKey}
              onChange={setTemplateKey}
            />
          )}
        </Section>
      )}

      <IconPicker value={icon} defaultIcon={defaultIcon} accent={accent} onChange={setIcon} />
      <AccentPicker value={accent} onChange={setAccent} />

      {formError ? <InlineMessage message={formError} /> : null}

      {current && (
        <Section label={t('common.manage')}>
          <Group>
            <ActionRow
              icon={current.archivedAt ? 'arrow-undo-outline' : 'archive-outline'}
              label={current.archivedAt ? t('common.restore') : t('common.archive')}
              hint={
                kind === 'type'
                  ? t('catalog.form.typeArchivedHint')
                  : t('catalog.form.categoryArchivedHint')
              }
              onPress={toggleArchived}
              disabled={busy}
            />
            {isSystem ? null : (
              <ActionRow
                icon="trash-outline"
                label={t('common.delete')}
                onPress={confirmDelete}
                disabled={busy}
              />
            )}
          </Group>
        </Section>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fixed: {
    gap: spacing.xs,
  },
});

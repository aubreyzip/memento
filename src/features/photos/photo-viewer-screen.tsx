import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { showDialog } from '@/components/dialog';
import { EmptyState, InlineMessage } from '@/components/feedback';
import { Group, Screen } from '@/components/layout';
import { radius, spacing } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { useTranslation } from '@/localization/localization-provider';

import { usePhoto } from './photo-section';

/** One photo at full size, decrypted in memory, with Delete (FR-050). No sharing (O-012). */
export function PhotoViewerScreen({ id }: { id: string }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { photos } = useCatalogServices();
  const { data } = useCatalogData(async ({ photos }) => ({ attachment: await photos.get(id) }));
  const attachment = data?.attachment;
  const uri = usePhoto(attachment, 'original');
  const [error, setError] = useState<string | null>(null);

  const confirmDelete = () =>
    showDialog(t('photos.deleteTitle'), t('photos.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await photos.remove(id);
            router.back();
          } catch (caught) {
            setError(errorMessage(caught, t));
          }
        },
      },
    ]);

  return (
    <Screen>
      <Stack.Screen options={{ title: t('photos.viewerTitle') }} />
      {!data ? null : !attachment ? (
        <EmptyState icon="help-circle-outline" title={t('errors.not-found')} />
      ) : uri === undefined ? (
        <View style={[styles.placeholder, { backgroundColor: c.surface }]}>
          <ActivityIndicator color={c.primary} />
        </View>
      ) : uri === null ? (
        <EmptyState icon="alert-circle-outline" title={t('photos.unavailable')} />
      ) : (
        <Image
          source={{ uri }}
          accessibilityIgnoresInvertColors
          accessibilityLabel={t('photos.viewerTitle')}
          resizeMode="contain"
          style={[styles.image, { aspectRatio: attachment.width / attachment.height }]}
        />
      )}
      {error ? <InlineMessage message={error} /> : null}
      {attachment ? (
        <Group>
          <ActionRow icon="trash-outline" label={t('photos.delete')} onPress={confirmDelete} />
        </Group>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  image: {
    width: '100%',
    borderRadius: radius.md,
  },
  placeholder: {
    height: 240,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
});

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { InlineMessage } from '@/components/feedback';
import type { Attachment } from '@/domain/attachments';
import { LIMITS } from '@/domain/limits';
import { Icon } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { useTranslation } from '@/localization/localization-provider';

const THUMBNAIL_SIZE = 104;
const MEGABYTE = 1024 * 1024;

/** A decrypted photo as a `data:` URI; `null` when it cannot be opened, `undefined` while loading. */
export function usePhoto(attachment: Attachment | undefined, variant: 'original' | 'thumbnail') {
  const { photos } = useCatalogServices();
  const key = attachment ? `${attachment.id}:${variant}` : null;
  const [loaded, setLoaded] = useState<{ key: string; uri: string | null } | null>(null);
  useEffect(() => {
    let current = true;
    if (attachment && key) {
      photos.load(attachment, variant).then((uri) => current && setLoaded({ key, uri }));
    }
    return () => {
      current = false;
    };
  }, [attachment, key, photos, variant]);
  // A result for another photo (before the new one loads) counts as still loading.
  return loaded && loaded.key === key ? loaded.uri : undefined;
}

function Thumbnail({ attachment, label }: { attachment: Attachment; label: string }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const uri = usePhoto(attachment, 'thumbnail');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={uri === null ? `${label}, ${t('photos.unavailable')}` : label}
      onPress={() => router.push(`/photo/${attachment.id}`)}
      style={[styles.thumbnail, { backgroundColor: c.surface }]}>
      {uri ? (
        <Image source={{ uri }} style={styles.thumbnailImage} accessibilityIgnoresInvertColors />
      ) : (
        <Icon
          name={uri === null ? 'alert-circle-outline' : 'image-outline'}
          color={c.textSecondary}
        />
      )}
    </Pressable>
  );
}

/**
 * Photos of an entry (FR-049, FR-050): encrypted thumbnails, the picker for the remaining room
 * (O-027: up to 10), and messages for photos that were skipped.
 */
export function PhotoSection({ entryId }: { entryId: string }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { photos } = useCatalogServices();
  const { data, reload } = useCatalogData(({ photos }) => photos.list(entryId));
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);

  const add = async () => {
    setBusy(true);
    setMessages([]);
    try {
      const result = await photos.addFromLibrary(entryId);
      const next: string[] = [];
      if (result.tooLarge > 0) {
        next.push(
          t('photos.tooLarge', { max: LIMITS.imageIntakeBytes / MEGABYTE, count: result.tooLarge }),
        );
      }
      if (result.failed > 0) next.push(t('photos.failed', { count: result.failed }));
      setMessages(next);
    } catch (error) {
      setMessages([errorMessage(error, t)]);
    } finally {
      setBusy(false);
      reload();
    }
  };

  const list = data ?? [];
  const full = list.length >= LIMITS.photosPerEntry;
  const disabled = busy || !data || full;
  return (
    <View style={styles.section}>
      {/* One heading, read as "Photos (2 of 10)"; shown as a label and a quiet count. */}
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={t('photos.heading', { count: list.length, max: LIMITS.photosPerEntry })}
        style={styles.header}>
        <Text style={[typography.label, { color: c.textSecondary }]}>{t('photos.label')}</Text>
        <Text style={[typography.caption, { color: c.textSecondary }]}>
          {t('photos.count', { count: list.length, max: LIMITS.photosPerEntry })}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.strip}
        contentContainerStyle={styles.stripContent}>
        {list.map((attachment, index) => (
          <Thumbnail
            key={attachment.id}
            attachment={attachment}
            label={t('photos.photo', { index: index + 1, count: list.length })}
          />
        ))}
        {/* The last tile adds photos; it stays visible (disabled) when the entry is full. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('photos.add')}
          accessibilityState={{ disabled, busy }}
          disabled={disabled}
          onPress={add}
          style={({ pressed }) => [
            styles.thumbnail,
            styles.addTile,
            { borderColor: c.primary },
            (pressed || disabled) && styles.dimmed,
          ]}>
          {busy ? (
            <ActivityIndicator color={c.primary} />
          ) : (
            <Icon name="images-outline" color={c.primary} />
          )}
          <Text style={[styles.addLabel, { color: c.primary }]}>{t('photos.add')}</Text>
        </Pressable>
      </ScrollView>
      {messages.map((message) => (
        <InlineMessage key={message} message={message} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  strip: {
    marginHorizontal: -spacing.md,
  },
  stripContent: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  thumbnail: {
    width: THUMBNAIL_SIZE,
    height: THUMBNAIL_SIZE,
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  addTile: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    gap: spacing.xs,
    padding: spacing.xs,
  },
  addLabel: {
    ...typography.caption,
    fontWeight: '700',
    textAlign: 'center',
  },
  dimmed: {
    opacity: 0.5,
  },
});

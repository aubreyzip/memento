import { StyleSheet, View } from 'react-native';

import { contrastRatio } from './contrast';
import { Icon, type IconName } from './icons';
import { palette, radius } from './tokens';
import { useThemeColors } from './use-theme-colors';

/** Burgundy or cream, whichever reads better on `background` (a palette color). */
function iconColorOn(background: string): string {
  try {
    return contrastRatio(palette.burgundy, background) >= contrastRatio(palette.cream, background)
      ? palette.burgundy
      : palette.cream;
  } catch {
    return palette.burgundy; // not a #RRGGBB value; stored colors are validated, so unexpected
  }
}

/**
 * A rounded tile with an icon: the "face" of a collection, type, or category. The tile is
 * decorative (O-042): the item's name next to it always carries the meaning. Without an accent
 * the tile uses the theme's highlight surface.
 */
export function IconTile({
  icon,
  accent,
  size = 44,
}: {
  icon: IconName;
  accent?: string | null;
  size?: number;
}) {
  const c = useThemeColors();
  const background = accent ?? c.highlight;
  return (
    <View
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: size * 0.3, backgroundColor: background },
      ]}>
      <Icon name={icon} size={Math.round(size * 0.5)} color={iconColorOn(background)} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
});

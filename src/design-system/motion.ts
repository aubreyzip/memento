import { useEffect, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation } from 'react-native';

import { motion } from './tokens';

/**
 * Whether the user asked the system to reduce motion (Android "Remove animations"). Motion in
 * Memento is skipped when this is on; the end state is shown at once (O-060).
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let current = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => current && setReduced(enabled))
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      current = false;
      subscription?.remove();
    };
  }, []);
  return reduced;
}

/**
 * Animates the next layout change (rows appearing, disappearing, or moving) with a short ease.
 * Does nothing when motion is reduced.
 */
export function animateNextLayout(reduced: boolean) {
  if (reduced) return;
  LayoutAnimation.configureNext(
    LayoutAnimation.create(
      motion.normal,
      LayoutAnimation.Types.easeInEaseOut,
      LayoutAnimation.Properties.opacity,
    ),
  );
}

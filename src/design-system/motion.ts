import { useEffect, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation } from 'react-native';

/**
 * Motion is short and purposeful, and is skipped entirely when the system "Remove animations"
 * setting is on (reduce motion). Durations in milliseconds.
 */
export const motion = {
  /** Content appearing on screen. */
  enter: 220,
  /** Sections opening or closing. */
  layout: 180,
  /** Distance content rises while it fades in, in dp. */
  rise: 8,
  /** Scale of a pressed control. */
  pressedScale: 0.98,
} as const;

/** True while the system asks for reduced motion. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let current = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => current && setReduced(value))
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      current = false;
      subscription?.remove();
    };
  }, []);
  return reduced;
}

/** Animates the next layout change (a section opening or closing), unless motion is reduced. */
export function animateNextLayout(reduced: boolean) {
  if (reduced) return;
  LayoutAnimation.configureNext(
    LayoutAnimation.create(
      motion.layout,
      LayoutAnimation.Types.easeInEaseOut,
      LayoutAnimation.Properties.opacity,
    ),
  );
}

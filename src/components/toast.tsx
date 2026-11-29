import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '@/design-system/motion';
import { motion, radius, spacing, TOUCH_TARGET, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

type ToastAction = { label: string; onPress: () => void };
type Toast = { id: number; message: string; action?: ToastAction };

type ToastApi = {
  /** Shows a short confirmation; an action (for example Undo) keeps it on screen longer. */
  show: (message: string, action?: ToastAction) => void;
};

const SHORT_MS = 3500;
const WITH_ACTION_MS = 6000;
/** Clears the tab bar on the primary areas; on other screens it sits slightly higher. */
const BOTTOM_OFFSET = 72;

const ToastContext = createContext<ToastApi>({ show: () => {} });

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

/**
 * Brief, non-blocking feedback after an action (saved, archived, completed), with an optional
 * Undo. It is announced to screen readers, and it fades and slides only when motion is allowed.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const nextId = useRef(0);

  const show = useCallback((message: string, action?: ToastAction) => {
    nextId.current += 1;
    setToast({ id: nextId.current, message, action });
    AccessibilityInfo.announceForAccessibility(message);
  }, []);
  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={() => setToast(null)} /> : null}
    </ToastContext.Provider>
  );
}

function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  // One Animated.Value for the toast's lifetime (state, not a ref, so render may read it).
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));

  useEffect(() => {
    if (!reduced) {
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.normal,
        useNativeDriver: true,
      }).start();
    } else {
      progress.setValue(1);
    }
    const timer = setTimeout(onDone, toast.action ? WITH_ACTION_MS : SHORT_MS);
    return () => clearTimeout(timer);
  }, [onDone, progress, reduced, toast.action]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + BOTTOM_OFFSET }]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        style={[
          styles.toast,
          { backgroundColor: c.textPrimary, opacity: progress, transform: [{ translateY }] },
        ]}>
        <Text style={[styles.message, { color: c.background }]}>{toast.message}</Text>
        {toast.action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={toast.action.label}
            onPress={() => {
              toast.action?.onPress();
              onDone();
            }}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <Text style={[styles.actionLabel, { color: c.background }]}>{toast.action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    alignItems: 'center',
  },
  toast: {
    minHeight: TOUCH_TARGET,
    maxWidth: 560,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radius.md,
    elevation: 4,
  },
  message: {
    ...typography.body,
    flex: 1,
    paddingVertical: spacing.sm,
  },
  action: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    ...typography.label,
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.7,
  },
});

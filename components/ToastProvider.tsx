import { useSoftScreen } from '@/design/softUI';
import { useReducedMotion } from '@/components/Motion';
import { Feather } from '@expo/vector-icons';
import React from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, View, Easing, Platform } from 'react-native';
import { color, radius, space } from '@/design/tokens';
import { systemPalette } from '@/design/system';

type ToastType = 'success' | 'info' | 'error';

type ToastRecord = {
  id: string;
  message: string;
  type: ToastType;
};

type ToastContextValue = {
  showToast: (message: string, type?: ToastType, durationMs?: number) => void;
};

const ToastContext = React.createContext<ToastContextValue | undefined>(undefined);

const DEFAULT_DURATION = 2400;
const ERROR_DURATION = 6000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastRecord[]>([]);
  const [dismissingIds, setDismissingIds] = React.useState<Set<string>>(() => new Set());

  const removeToast = React.useCallback((id: string) => {
    setDismissingIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = React.useCallback(
    (message: string, type: ToastType = 'info', durationMs?: number) => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const toast: ToastRecord = { id, message, type };
      setToasts((prev) => [...prev, toast]);
      if (Platform.OS !== 'web') {
        AccessibilityInfo.announceForAccessibility(message);
      }

      setTimeout(() => {
        setDismissingIds((prev) => new Set(prev).add(id));
        setTimeout(() => removeToast(id), 200);
      }, durationMs ?? (type === 'error' ? ERROR_DURATION : DEFAULT_DURATION));
    },
    [removeToast],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <ToastViewport toasts={toasts} dismissing={dismissingIds} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return context;
}

function ToastViewport({ toasts, dismissing }: { toasts: ToastRecord[]; dismissing: Set<string> }) {
  const { styles } = useSoftScreen(baseStyles);
  return (
    <View pointerEvents="none" style={styles.viewport}>
      {Platform.OS === 'web' ? (
        <>
          <View aria-live="assertive" style={styles.toastGroup}>
            {toasts.filter((toast) => toast.type === 'error').map((toast) => (
              <ToastItem key={toast.id} toast={toast} isDismissing={dismissing.has(toast.id)} />
            ))}
          </View>
          <View aria-live="polite" style={styles.toastGroup}>
            {toasts.filter((toast) => toast.type !== 'error').map((toast) => (
              <ToastItem key={toast.id} toast={toast} isDismissing={dismissing.has(toast.id)} />
            ))}
          </View>
        </>
      ) : toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} isDismissing={dismissing.has(toast.id)} />
        ))}
    </View>
  );
}

function ToastItem({ toast, isDismissing }: { toast: ToastRecord; isDismissing: boolean }) {
  const { styles } = useSoftScreen(baseStyles);
  const reduced = useReducedMotion();
  const [progress] = React.useState(() => new Animated.Value(reduced ? 1 : 0));
  React.useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: isDismissing ? 0 : 1,
      duration: reduced ? 0 : isDismissing ? 160 : 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced, isDismissing]);

  return (
    <Animated.View
      style={[
        styles.toast,
        {
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
          opacity: progress,
        },
      ]}
    >
      <Feather
        name={toast.type === 'success' ? 'check-circle' : toast.type === 'error' ? 'alert-circle' : 'info'}
        size={20}
        color={systemPalette[toast.type]}
      />
      <Text style={styles.toastText}>{toast.message}</Text>
    </Animated.View>
  );
}

const baseStyles = StyleSheet.create({
  viewport: {
    position: 'absolute',
    top: Platform.select({ ios: 80, android: 60 }),
    left: 0,
    right: 0,
    paddingHorizontal: space.lg,
    gap: 8,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    paddingVertical: 16,
    paddingHorizontal: 16,
    backgroundColor: color.card,
    shadowColor: 'rgba(16,22,34,0.18)',
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  toastGroup: {
    gap: 8,
  },
  toastText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: color.text,
  },
});

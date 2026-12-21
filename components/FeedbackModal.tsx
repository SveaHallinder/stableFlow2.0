import { useSoftScreen } from '@/design/softUI';
import { MotionModal as Modal } from '@/components/Motion';
import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip } from '@/components/Primitives';
import { theme } from '@/components/theme';
import { useToast } from '@/components/ToastProvider';
import { useAppData } from '@/context/AppDataContext';
import { radius, space } from '@/design/tokens';
import {
  FEEDBACK_CATEGORY_OPTIONS,
  FEEDBACK_PLACEHOLDER,
  FEEDBACK_SUCCESS_MESSAGE,
  resolveAppVersion,
  submitAppFeedback,
  type FeedbackCategory,
} from '@/lib/appFeedback';

const palette = theme.colors;

type FeedbackContextValue = {
  open: () => void;
  close: () => void;
};

const FeedbackContext = React.createContext<FeedbackContextValue | undefined>(undefined);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = React.useState(false);
  const value = React.useMemo<FeedbackContextValue>(
    () => ({
      open: () => setVisible(true),
      close: () => setVisible(false),
    }),
    [],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <FeedbackModal visible={visible} onClose={() => setVisible(false)} />
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const context = React.useContext(FeedbackContext);
  if (!context) {
    throw new Error('useFeedback must be used within FeedbackProvider');
  }
  return context;
}

export function useFeedbackOptional() {
  return React.useContext(FeedbackContext);
}

type FeedbackModalProps = {
  visible: boolean;
  onClose: () => void;
};

export function FeedbackModal({ visible, onClose }: FeedbackModalProps) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const toast = useToast();
  const { state } = useAppData();
  const [category, setCategory] = React.useState<FeedbackCategory | null>(null);
  const [message, setMessage] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!visible) {
      setCategory(null);
      setMessage('');
      setSubmitting(false);
      setError(null);
    }
  }, [visible]);

  const canSubmit = Boolean(category && message.trim() && !submitting);

  const handleSubmit = React.useCallback(async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    const result = await submitAppFeedback({
      category,
      message,
      userId: state.currentUserId || state.sessionUserId,
      stableId: state.currentStableId || null,
      screen: pathname,
      appVersion: resolveAppVersion(),
      platform: Platform.OS,
    });
    setSubmitting(false);
    if (!result.success) {
      setError(result.reason);
      return;
    }
    onClose();
    toast.showToast(FEEDBACK_SUCCESS_MESSAGE, 'success');
  }, [
    category,
    message,
    onClose,
    pathname,
    state.currentStableId,
    state.currentUserId,
    state.sessionUserId,
    submitting,
    toast,
  ]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={submitting ? undefined : onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Stäng feedback"
          disabled={submitting}
          style={styles.backdrop}
          onPress={submitting ? undefined : onClose}
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(20, insets.bottom + 12) }]}
          accessibilityViewIsModal
        >
          <View style={styles.handle} />
          <View style={styles.headingRow}>
            <View style={styles.headingBody}>
              <Text accessibilityRole="header" style={styles.heading}>
                Skicka feedback
              </Text>
              <Text style={styles.hint}>
                Berätta om en bugg, förbättring eller ett önskemål. Vi läser allt.
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Stäng feedback"
              disabled={submitting}
              onPress={onClose}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={22} color={palette.primaryText} />
            </TouchableOpacity>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.form}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.label}>Kategori</Text>
            <View style={styles.chips}>
              {FEEDBACK_CATEGORY_OPTIONS.map((option) => {
                const selected = category === option.category;
                return (
                  <Chip
                    key={option.category}
                    label={option.label}
                    active={selected}
                    disabled={submitting}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, disabled: submitting }}
                    onPress={() => setCategory(option.category)}
                    style={styles.chip}
                  />
                );
              })}
            </View>

            <Text style={styles.label}>Beskrivning</Text>
            <TextInput
              accessibilityLabel="Feedbackbeskrivning"
              style={styles.input}
              value={message}
              onChangeText={setMessage}
              editable={!submitting}
              multiline
              maxLength={4000}
              placeholder={FEEDBACK_PLACEHOLDER}
              placeholderTextColor={palette.mutedText}
            />

            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Skicka"
              accessibilityState={{ disabled: !canSubmit, busy: submitting }}
              disabled={!canSubmit}
              onPress={() => {
                void handleSubmit();
              }}
              style={[styles.submitButton, !canSubmit && styles.disabled]}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color={palette.inverseText} />
              ) : (
                <Text style={styles.submitText}>Skicka</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
  },
  sheet: {
    maxHeight: '88%',
    backgroundColor: palette.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    paddingHorizontal: 20,
    gap: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOpacity: 0.14,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: -8 },
      },
      android: { elevation: 16 },
      default: {},
    }),
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 999,
    backgroundColor: palette.border,
    marginBottom: 6,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  headingBody: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  heading: {
    fontFamily: theme.fonts.medium,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
    color: palette.primaryText,
  },
  closeButton: {
    width: space.touchTarget,
    height: space.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: {
    gap: 12,
    paddingBottom: 8,
  },
  label: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    color: palette.primaryText,
  },
  hint: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: palette.secondaryText,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minWidth: 0,
    paddingHorizontal: 14,
  },
  input: {
    minHeight: 120,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: palette.primaryText,
    backgroundColor: palette.surfaceMuted,
    fontFamily: theme.fonts.regular,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  error: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    color: palette.error,
  },
  submitButton: {
    minHeight: space.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: palette.primary,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  submitText: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    color: palette.inverseText,
  },
  disabled: {
    opacity: 0.5,
  },
});

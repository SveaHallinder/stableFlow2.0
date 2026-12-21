import { useSoftScreen } from '@/design/softUI';
import { MotionModal as Modal } from '@/components/Motion';
import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/components/theme';
import { radius } from '@/design/tokens';
import type { ContentReportCategory } from '@/context/AppDataContext';

const palette = theme.colors;

export const REPORT_REASON_OPTIONS: {
  category: ContentReportCategory;
  label: string;
  description: string;
}[] = [
  {
    category: 'inappropriate',
    label: 'Olämpligt innehåll',
    description: 'Stötande, sexuellt eller olämpligt material.',
  },
  {
    category: 'harassment',
    label: 'Trakasserier',
    description: 'Hot, hat eller upprepade kränkningar.',
  },
  {
    category: 'spam',
    label: 'Spam',
    description: 'Reklam, bedrägeri eller oönskade massutskick.',
  },
  {
    category: 'other',
    label: 'Annat',
    description: 'Något annat som bryter mot trygg användning.',
  },
];

type ReportMessageModalProps = {
  visible: boolean;
  submitting?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (input: { category: ContentReportCategory; details?: string }) => void | Promise<void>;
};

export function ReportMessageModal({
  visible,
  submitting = false,
  error = null,
  onClose,
  onSubmit,
}: ReportMessageModalProps) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const [category, setCategory] = React.useState<ContentReportCategory | null>(null);
  const [details, setDetails] = React.useState('');

  React.useEffect(() => {
    if (!visible) {
      setCategory(null);
      setDetails('');
    }
  }, [visible]);

  const handleSubmit = () => {
    if (!category || submitting) return;
    void onSubmit({
      category,
      details: details.trim() ? details.trim() : undefined,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={submitting ? undefined : onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.headingRow}>
            <View style={styles.headingBody}>
              <Text accessibilityRole="header" style={styles.heading}>
                Rapportera meddelande
              </Text>
              <Text style={styles.hint}>
                Välj en anledning. Rapporten går till stallansvariga för granskning.
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Stäng rapportering"
              disabled={submitting}
              onPress={onClose}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={24} color={palette.primaryText} />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
            {REPORT_REASON_OPTIONS.map((option) => {
              const selected = category === option.category;
              return (
                <TouchableOpacity
                  key={option.category}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked: selected, disabled: submitting }}
                  disabled={submitting}
                  onPress={() => setCategory(option.category)}
                  style={[styles.option, selected && styles.optionSelected]}
                  activeOpacity={0.85}
                >
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={palette.primaryText}
                  />
                  <View style={styles.optionBody}>
                    <Text style={styles.optionLabel}>{option.label}</Text>
                    <Text style={styles.hint}>{option.description}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            <Text style={styles.label}>Kort beskrivning (valfritt)</Text>
            <TextInput
              accessibilityLabel="Valfri beskrivning av rapporten"
              style={styles.input}
              value={details}
              onChangeText={setDetails}
              editable={!submitting}
              multiline
              maxLength={400}
              placeholder="Berätta kort vad som hänt…"
              placeholderTextColor={palette.mutedText}
            />
            <Text style={styles.hint}>Högst 400 tecken.</Text>

            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Skicka rapport"
              accessibilityState={{ disabled: submitting || !category, busy: submitting }}
              disabled={submitting || !category}
              onPress={handleSubmit}
              style={[styles.submitButton, (submitting || !category) && styles.disabled]}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color={palette.inverseText} />
              ) : (
                <Text style={styles.submitText}>Skicka rapport</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Avbryt rapportering"
              disabled={submitting}
              onPress={onClose}
              style={styles.cancelButton}
              activeOpacity={0.85}
            >
              <Text style={styles.cancelText}>Avbryt</Text>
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
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.24)',
  },
  sheet: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '92%',
    backgroundColor: palette.surface,
    borderRadius: 24,
    padding: 20,
    gap: 16,
    borderWidth: 1,
    borderColor: palette.border,
  },
  headingRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headingBody: { flex: 1, minWidth: 0, gap: 6 },
  heading: { fontFamily: theme.fonts.medium, fontSize: 19, color: palette.primaryText },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  form: { gap: 12, paddingBottom: 8 },
  label: { fontFamily: theme.fonts.medium, fontSize: 14, color: palette.primaryText },
  hint: { fontFamily: theme.fonts.regular, fontSize: 13, lineHeight: 20, color: palette.secondaryText },
  error: { fontFamily: theme.fonts.regular, fontSize: 13, lineHeight: 20, color: palette.error },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.surfaceMuted,
  },
  optionSelected: {
    borderColor: palette.primaryText,
    backgroundColor: palette.surface,
  },
  optionBody: { flex: 1, minWidth: 0, gap: 2 },
  optionLabel: { fontFamily: theme.fonts.medium, fontSize: 15, color: palette.primaryText },
  input: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: palette.primaryText,
    backgroundColor: palette.surface,
    fontFamily: theme.fonts.regular,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  submitButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: palette.primary,
    paddingHorizontal: 16,
  },
  submitText: { fontFamily: theme.fonts.medium, fontSize: 15, color: palette.inverseText },
  cancelButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontFamily: theme.fonts.medium, fontSize: 14, color: palette.secondaryText },
  disabled: { opacity: 0.5 },
});

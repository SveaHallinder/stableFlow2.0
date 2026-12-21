import { useSoftScreen } from '@/design/softUI';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { MotionModal as Modal } from '@/components/Motion';
import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { color, radius, space } from '@/design/tokens';
import { systemPalette } from '@/design/system';
import { theme } from '@/components/theme';
import { Feather } from '@expo/vector-icons';
import type { ActionResult, AssignmentSlot } from '@/context/AppDataContext';
import { generateId } from '@/lib/ids';
import { isValidISODate, isValidTime } from '@/lib/dateValidation';
import { DateTimeField } from '@/components/DateTimeField';

type DateOption = {
  label: string;
  value: string;
};

export type AssignmentModalSubmit = {
  requestId?: string;
  date?: string;
  slot?: AssignmentSlot;
  note?: string;
  assignToCurrentUser?: boolean;
  assigneeId?: string | null;
  noteProvided: boolean;
  labelOverride?: string;
  time?: string;
};

type NewAssignmentModalProps = {
  visible: boolean;
  scopeKey: string;
  onClose: () => void;
  onSubmit: (input: AssignmentModalSubmit) => Promise<ActionResult<unknown>>;
  dateOptions: DateOption[];
  initialDate?: string;
  initialSlot?: AssignmentSlot;
  initialNote?: string;
  initialLabel?: string;
  initialTime?: string;
  initialAssignToMe?: boolean;
  members?: { id: string; name: string }[];
  initialAssigneeId?: string | null;
  mode?: 'create' | 'edit';
  onDelete?: () => Promise<ActionResult>;
};

const slots: { label: string; value: AssignmentSlot }[] = [
  { label: 'Morgon', value: 'Morning' },
  { label: 'Lunch', value: 'Lunch' },
  { label: 'Kväll', value: 'Evening' },
];

export function NewAssignmentModal({
  visible,
  scopeKey,
  onClose,
  onSubmit,
  dateOptions,
  initialDate,
  initialSlot,
  initialNote,
  initialLabel,
  initialTime,
  initialAssignToMe,
  members,
  initialAssigneeId,
  mode = 'create',
  onDelete,
}: NewAssignmentModalProps) {
  const { styles } = useSoftScreen(baseStyles);
  const mobile = !useIsDesktopWeb();
  const defaultDate = initialDate ?? dateOptions[0]?.value ?? '';
  const defaultSlot = initialSlot ?? 'Morning';
  const defaultNote = initialNote ?? '';
  const defaultLabel = initialLabel ?? '';
  const defaultTime = initialTime ?? '';

  const [selectedDate, setSelectedDate] = React.useState<string>(() => defaultDate);
  const [selectedSlot, setSelectedSlot] = React.useState<AssignmentSlot>(() => defaultSlot);
  const [note, setNote] = React.useState(defaultNote);
  const [label, setLabel] = React.useState(defaultLabel);
  const [time, setTime] = React.useState(defaultTime);
  const [assignToMe, setAssignToMe] = React.useState(initialAssignToMe ?? false);
  const [assigneeId, setAssigneeId] = React.useState<string | null>(initialAssigneeId ?? null);
  const [labelTouched, setLabelTouched] = React.useState(false);
  const [timeTouched, setTimeTouched] = React.useState(false);
  const wasVisible = React.useRef(false);
  const savingRef = React.useRef(false);
  const requestId = React.useRef<string | undefined>(undefined);
  const [pending, setPending] = React.useState<'save' | 'delete' | null>(null);
  const [error, setError] = React.useState('');

  const title = mode === 'edit' ? 'Redigera pass' : 'Nytt pass';
  const primaryLabel = mode === 'edit' ? 'Spara ändringar' : 'Skapa pass';
  const showDelete = mode === 'edit' && !!onDelete;

  React.useEffect(() => {
    if (!visible) {
      wasVisible.current = false;
      return;
    }
    if (!wasVisible.current) {
      wasVisible.current = true;
      requestId.current = generateId();
      const nextDate = initialDate ?? dateOptions[0]?.value ?? '';
      const nextSlot = initialSlot ?? 'Morning';
      const nextNote = initialNote ?? '';
      const nextLabel = initialLabel ?? '';
      const nextTime = initialTime ?? '';

      setSelectedDate(nextDate);
      setSelectedSlot(nextSlot);
      setNote(nextNote);
      setLabel(nextLabel);
      setTime(nextTime);
      setAssignToMe(initialAssignToMe ?? false);
      setAssigneeId(initialAssigneeId ?? null);
      setLabelTouched(false);
      setTimeTouched(false);
      setError('');
    }
  }, [
    visible,
    dateOptions,
    initialDate,
    initialSlot,
    initialNote,
    initialAssignToMe,
    initialAssigneeId,
    initialLabel,
    initialTime,
  ]);

  const handleClose = () => {
    if (!savingRef.current) onClose();
  };

  const runAction = async (action: 'save' | 'delete', operation: () => Promise<ActionResult<unknown>>) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setPending(action);
    setError('');
    try {
      const result = await operation();
      if (result.success) onClose();
      else setError(result.reason);
    } catch (cause) {
      console.warn('[assignment modal] Passåtgärden misslyckades', cause);
      setError(action === 'delete'
        ? 'Passet kunde inte tas bort. Försök igen.'
        : 'Passet kunde inte sparas. Försök igen.');
    } finally {
      savingRef.current = false;
      setPending(null);
    }
  };

  const handleSubmit = () => {
    if (!selectedDate) {
      setError('Välj ett datum.');
      return;
    }
    if (!isValidISODate(selectedDate)) {
      setError('Ange ett giltigt datum i formatet ÅÅÅÅ-MM-DD.');
      return;
    }
    if (time.trim() && !isValidTime(time.trim())) {
      setError('Ange en giltig tid i formatet HH:MM (00:00–23:59).');
      return;
    }

    const cleanedNote = note.trim();
    const baselineNote = (initialNote ?? '').trim();
    const noteChanged = mode === 'edit' ? cleanedNote !== baselineNote : cleanedNote.length > 0;

    void runAction('save', () => onSubmit({
      requestId: mode === 'create' ? requestId.current : undefined,
      date: selectedDate,
      slot: selectedSlot,
      note: cleanedNote,
      assignToCurrentUser: assignToMe,
      assigneeId: members ? assigneeId : undefined,
      noteProvided: noteChanged,
      labelOverride: labelTouched ? label.trim() : undefined,
      time: timeTouched ? time.trim() : undefined,
    }));
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={handleClose} disabled={pending !== null} />
        <ScrollView style={styles.sheetContainer} contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View style={styles.titleBlock}>
              {!mobile && <Text style={styles.eyebrow}>STALLPASS</Text>}
              <Text style={[styles.title, mobile && styles.mobileTitle]}>{title}</Text>
            </View>
            <TouchableOpacity style={styles.closeButton} onPress={handleClose} disabled={pending !== null} accessibilityRole="button" accessibilityLabel="Stäng passformuläret">
              <Feather name="x" size={22} color={color.text} />
            </TouchableOpacity>
          </View>
          <Text style={styles.description}>Välj datum och tid, och vem som ansvarar. Återkommande pass skapar du från Schema.</Text>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Datum</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
              {dateOptions.map((option) => {
                const active = option.value === selectedDate;
                return (
                  <TouchableOpacity
                    key={option.value}
                    disabled={pending !== null}
                    accessibilityRole="button" accessibilityState={{ selected: active, disabled: pending !== null }}
                    style={[styles.optionChip, mobile && styles.mobileOption, active && (mobile ? styles.mobileSelected : styles.optionChipActive)]}
                    onPress={() => setSelectedDate(option.value)}
                  >
                    <Text style={[styles.optionChipLabel, active && styles.optionChipLabelActive]}>
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Pass</Text>
            <View style={styles.optionRow}>
              {slots.map((slot) => {
                const active = slot.value === selectedSlot;
                return (
                  <TouchableOpacity
                    key={slot.value}
                    disabled={pending !== null}
                    accessibilityRole="button" accessibilityState={{ selected: active, disabled: pending !== null }}
                    style={[styles.optionChip, mobile && styles.mobileOption, active && (mobile ? styles.mobileSelected : styles.optionChipActive)]}
                    onPress={() => setSelectedSlot(slot.value)}
                  >
                    <Text style={[styles.optionChipLabel, active && styles.optionChipLabelActive]}>
                      {slot.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Benämning</Text>
            <TextInput
              editable={pending === null}
              value={label}
              onChangeText={(value) => {
                setLabel(value);
                setLabelTouched(true);
              }}
              accessibilityLabel="Passets benämning"
              placeholder="Ex. Mockning, Harva ridhus"
              placeholderTextColor={color.textMuted}
              style={[styles.compactInput, mobile && styles.mobileField]}
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Tid</Text>
            <DateTimeField
              mode="time"
              label="Pass: tid"
              scopeKey={scopeKey}
              active={visible}
              allowClear
              editable={pending === null}
              value={time}
              onChangeText={(value) => {
                setTime(value);
                setTimeTouched(true);
              }}
              placeholder="07:00"
              placeholderTextColor={color.textMuted}
              style={[styles.compactInput, mobile && styles.mobileField]}
              keyboardType="numbers-and-punctuation"
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Anteckning</Text>
            <TextInput
              editable={pending === null}
              value={note}
              onChangeText={setNote}
              accessibilityLabel="Passets anteckning"
              placeholder="Beskrivning (valfritt)"
              placeholderTextColor={color.textMuted}
              style={[styles.noteInput, mobile && styles.mobileField]}
              multiline
              numberOfLines={4}
            />
          </View>

          {members ? <View style={styles.section}>
            <Text style={styles.assignToggleLabel}>Ansvarig</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Låt passet vara öppet" aria-pressed={assigneeId === null}
              disabled={pending !== null} style={[styles.assignToggle, mobile && styles.mobileOption, assigneeId === null && (mobile ? styles.mobileSelected : styles.assignToggleActive)]}
              onPress={() => setAssigneeId(null)}>
              <Text style={[styles.assignToggleLabel, assigneeId === null && styles.assignToggleLabelActive]}>Låt passet vara öppet</Text>
            </TouchableOpacity>
            {members.map(member => <TouchableOpacity key={member.id} accessibilityRole="button"
              accessibilityLabel={`Tilldela ${member.name}`} aria-pressed={assigneeId === member.id}
              disabled={pending !== null} style={[styles.assignToggle, mobile && styles.mobileOption, assigneeId === member.id && (mobile ? styles.mobileSelected : styles.assignToggleActive)]}
              onPress={() => setAssigneeId(member.id)}>
              <Text style={[styles.assignToggleLabel, assigneeId === member.id && styles.assignToggleLabelActive]}>{member.name}</Text>
            </TouchableOpacity>)}
            <Text style={styles.assignToggleLabel}>Saknas någon? Personen behöver först acceptera sin inbjudan och skapa konto.</Text>
          </View> : <>
          <TouchableOpacity
            disabled={pending !== null}
            style={[styles.assignToggle, mobile && styles.mobileOption, assignToMe && (mobile ? styles.mobileSelected : styles.assignToggleActive)]}
            onPress={() => setAssignToMe((prev) => !prev)}
          >
            <Text style={[styles.assignToggleLabel, assignToMe && styles.assignToggleLabelActive]}>
              {assignToMe ? 'Tilldelas mig direkt' : 'Låt passet vara öppet'}
            </Text>
          </TouchableOpacity>
          </>}

          {showDelete ? (
            <TouchableOpacity
              style={styles.deleteButton}
              accessibilityRole="button"
              disabled={pending !== null}
              onPress={() => onDelete && void runAction('delete', onDelete)}
            >
              <Text style={styles.deleteButtonLabel}>{pending === 'delete' ? 'Tar bort pass…' : 'Ta bort pass'}</Text>
            </TouchableOpacity>
          ) : null}

          {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}

          <View style={styles.actionRow}>
            <TouchableOpacity style={[styles.secondaryButton, mobile && styles.mobileCancel]} accessibilityRole="button" disabled={pending !== null} onPress={handleClose}>
              <Text style={styles.secondaryButtonLabel}>Avbryt</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.primaryButton, mobile && styles.mobileSubmit]} accessibilityRole="button" disabled={pending !== null} onPress={handleSubmit}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.primaryButtonLabel, mobile && { color: color.card }]}>{pending === 'save' ? 'Sparar pass…' : primaryLabel}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  mobileTitle: { fontSize: 23, lineHeight: 29, letterSpacing: -0.5 },
  mobileOption: { backgroundColor: '#F5F7FA', minHeight: 44, paddingHorizontal: 12, borderWidth: 0 },
  mobileSelected: { backgroundColor: '#DCEEFF', borderWidth: 0 },
  mobileField: { backgroundColor: '#F6F8FB', borderWidth: 0, borderRadius: 14 },
  mobileSubmit: { minHeight: 48, borderRadius: radius.full, backgroundColor: color.text, paddingVertical: 12 },
  mobileCancel: { minHeight: 48, borderWidth: 0, borderRadius: radius.full },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  titleBlock: { gap: 8, flex: 1 },
  eyebrow: { fontFamily: theme.fonts.medium, fontSize: 11, letterSpacing: 1.3, color: theme.colors.secondaryText },
  closeButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  description: { fontFamily: theme.fonts.regular, fontSize: 13, lineHeight: 20, color: theme.colors.secondaryText },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderBottomLeftRadius: Platform.OS === 'web' ? radius.xl : 0,
    borderBottomRightRadius: Platform.OS === 'web' ? radius.xl : 0,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xl,
    gap: 16,
  },
  sheetContainer: {
    width: '100%',
    maxWidth: 580,
    maxHeight: '90%',
    flexGrow: 0,
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderBottomLeftRadius: Platform.OS === 'web' ? radius.xl : 0,
    borderBottomRightRadius: Platform.OS === 'web' ? radius.xl : 0,
  },
  errorText: {
    fontFamily: theme.fonts.medium,
    color: systemPalette.error,
    fontSize: 14,
    lineHeight: 20,
  },
  title: {
    fontFamily: theme.fonts.medium,
    fontSize: 24,
    fontWeight: '500',
    color: color.text,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: color.text,
    letterSpacing: 0.3,
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionChip: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  optionChipActive: {
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: color.text,
  },
  optionChipLabel: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: color.text,
  },
  optionChipLabelActive: {
    color: color.text,
    fontWeight: '500',
  },
  noteInput: {
    fontFamily: theme.fonts.regular,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(15,22,34,0.12)',
    paddingHorizontal: 16,
    paddingVertical: 16,
    fontSize: 16,
    color: color.text,
    minHeight: 90,
    textAlignVertical: 'top',
  },
  compactInput: {
    minHeight: 48,
    fontFamily: theme.fonts.regular,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(15,22,34,0.12)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    fontSize: 16,
    color: color.text,
  },
  assignToggle: {
    borderRadius: radius.full,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    minHeight: 48,
    justifyContent: 'center',
  },
  assignToggleActive: {
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: color.text,
  },
  assignToggleLabel: {
    fontFamily: theme.fonts.regular,
    lineHeight: 20,
    fontSize: 13,
    color: color.text,
  },
  assignToggleLabelActive: {
    fontFamily: theme.fonts.medium,
    color: color.text,
    fontWeight: '500',
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
    marginTop: 8,
  },
  secondaryButton: {
    minHeight: 56,
    flex: 1,
    borderRadius: radius.full,
    borderWidth: 0,
    borderColor: 'rgba(15,22,34,0.12)',
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 16,
    color: color.text,
    fontWeight: '500',
  },
  primaryButton: {
    minHeight: 56,
    flex: 1,
    borderRadius: 8,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.text,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 16,
    color: color.text,
    fontWeight: '500',
  },
  deleteButton: { justifyContent: 'center', minHeight: 48,
    alignSelf: 'flex-start',
    paddingVertical: 8,
  },
  deleteButtonLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    color: systemPalette.error,
    fontWeight: '500',
  },
});

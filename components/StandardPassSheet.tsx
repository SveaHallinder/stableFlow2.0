import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useAppData } from '@/context/AppDataContext';
import { useSoftUI } from '@/design/softUI';
import { generateId } from '@/lib/ids';
import { MobileSheet } from '@/components/MobileSheet';
import { theme } from '@/components/theme';

const suggestions = [
  { labelOverride: 'Morgonfodring', time: '07:00', slot: 'Morning' },
  { labelOverride: 'Utsläpp', time: '08:00', slot: 'Morning' },
  { labelOverride: 'Insläpp', time: '16:00', slot: 'Evening' },
  { labelOverride: 'Kvällsfodring', time: '18:00', slot: 'Evening' },
] as const;

type Props = { date: string; stableId: string; onClose: () => void; onSaved: () => void };

export function StandardPassSheet({ date, stableId, onClose, onSaved }: Props) {
  const { actions, state } = useAppData();
  const soft = useSoftUI();
  const saving = React.useRef(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [rows, setRows] = React.useState(() => suggestions.map(pass => ({ ...pass, requestId: generateId(), checked: true })));
  const selected = rows.filter(row => row.checked);
  const day = new Date(`${date}T12:00:00`).toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' });

  const confirm = async () => {
    if (saving.current || !selected.length || stableId !== state.currentStableId) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      // The existing save action persists one shift at a time. Retry only the
      // remaining rows with their original request IDs after a partial save.
      for (const { requestId, labelOverride, slot, time } of selected) {
        const result = await actions.createAssignment({ stableId, date, requestId, labelOverride, slot, time });
        if (!result.success) {
          setError(`${labelOverride} kunde inte sparas. ${result.reason}`);
          return;
        }
        setRows(current => current.filter(row => row.requestId !== requestId));
      }
      onSaved();
    } catch {
      setError('Alla pass kunde inte sparas. Kontrollera anslutningen och försök igen.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <MobileSheet title="Standardpass" onClose={onClose} busy={busy}>
      <Text style={[styles.info, { color: soft.muted }]}>Välj vilka lediga pass du vill skapa för {day}.</Text>
      {rows.map(row => (
        <TouchableOpacity key={row.requestId} accessibilityRole="checkbox" accessibilityState={{ checked: row.checked, disabled: busy }}
          disabled={busy} style={styles.row} onPress={() => setRows(current => current.map(item =>
            item.requestId === row.requestId ? { ...item, checked: !item.checked } : item))}>
          <Feather name={row.checked ? 'check-circle' : 'circle'} size={19} color={row.checked ? theme.brand.tint : soft.muted} />
          <Text style={[styles.label, { flex: 1, color: soft.text }]}>{row.labelOverride}</Text>
          <Text style={[styles.label, { color: soft.muted }]}>{row.time}</Text>
        </TouchableOpacity>
      ))}
      {error ? <Text accessibilityRole="alert" style={[styles.info, { color: soft.red }]}>{suggestions.length - rows.length} sparade. {error}</Text> : null}
      <View style={{ marginTop: 16 }}>
        <TouchableOpacity accessibilityRole="button" disabled={busy || !selected.length} style={[styles.button, { backgroundColor: theme.brand.tint, opacity: selected.length ? 1 : 0.5 }]} onPress={confirm}>
          <Text style={[styles.label, { color: '#FFFFFF' }]}>{busy ? 'Sparar…' : `Skapa ${selected.length} pass`}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.button} onPress={onClose}>
          <Text style={[styles.label, { color: soft.text }]}>{rows.length < suggestions.length ? 'Stäng förslaget' : 'Avbryt'}</Text>
        </TouchableOpacity>
      </View>
    </MobileSheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: 'row', gap: 12, alignItems: 'center' },
  info: { fontFamily: theme.fonts.regular, fontSize: 14, lineHeight: 21, marginBottom: 8 },
  label: { fontFamily: theme.fonts.medium, fontSize: 15 },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
});

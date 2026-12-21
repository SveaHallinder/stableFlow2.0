import { useMemo, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { theme } from '@/components/theme';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { color } from './tokens';

const preference = 'stableflow.soft.dark';
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function readDark() {
  try {
    return (Platform.OS === 'web' ? globalThis.localStorage?.getItem(preference) : SecureStore.getItem(preference)) === '1';
  } catch {
    return false;
  }
}
let darkMode = readDark();

export function toggleSoftMode() {
  darkMode = !darkMode;
  listeners.forEach(notify => notify());
  const value = darkMode ? '1' : '0';
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(preference, value);
    else SecureStore.setItem(preference, value);
  } catch {
    // The preference still works for this session when storage is unavailable.
  }
}

function materials(dark: boolean) {
  const canvas = dark ? '#0E141B' : '#F3F6FA';
  const surface = dark ? '#17202B' : '#FFFFFF';
  const control = dark ? '#212D3B' : '#EAF0F6';
  const track = control;
  const text = dark ? '#F1F5F9' : '#111827';
  const muted = dark ? '#ACB9CC' : '#5A677A';
  const link = dark ? '#69BCFF' : color.accent;
  const amber = dark ? '#FBBF24' : '#A54C08';
  const green = dark ? '#86EFAC' : '#166534';
  const red = dark ? '#FF9A9F' : '#AE3540';
  const line = dark ? 'rgba(210,228,255,0.10)' : 'rgba(13,39,80,0.08)';
  const cardShadow = dark ? 'none' : '0px 4px 12px rgba(15,23,42,0.05)';
  const tint = 'rgba(33, 150, 243, 0.14)';
  const palette = {
    ...theme.colors, background: canvas, backgroundAlt: canvas, surface, surfaceMuted: track, surfaceTint: control,
    primaryText: text, secondaryText: muted, mutedText: muted, primary: link, accent: link, icon: text,
    warning: amber, success: green, error: red, border: line, divider: line,
  };
  return {
    palette, dark, canvas, surface, control, track, text, muted, link, amber, green, red, line,
    background: [canvas, canvas, canvas, canvas] as const,
    profile: dark ? ['#172B45', '#172130', canvas, canvas] as const : ['#E2EEF9', '#EBF2F8', canvas, canvas] as const,
    card: { backgroundColor: surface, boxShadow: cardShadow, borderWidth: 0, borderRadius: 20 },
    pill: { backgroundColor: control, borderWidth: 0, borderRadius: 20 },
    selected: { backgroundColor: dark ? control : surface, borderWidth: 0, borderRadius: 16 },
    disabled: { backgroundColor: dark ? control : '#DCE3EC', shadowOpacity: 0, boxShadow: 'none' },
    field: { backgroundColor: control, borderWidth: 0, borderRadius: 16 },
    blue: { backgroundColor: color.tint, borderWidth: 0, borderRadius: 22,
      shadowColor: color.tint, shadowOpacity: dark ? 0.20 : 0.26, shadowRadius: dark ? 8 : 14, shadowOffset: { width: 0, height: 4 } },
    tab: { backgroundColor: dark ? control : surface, boxShadow: cardShadow, borderRadius: 18 },
    tabMuted: dark ? muted : '#64748B',
    chip: { backgroundColor: surface, borderRadius: 18 },
    chipActive: { backgroundColor: tint, borderRadius: 18 },
    chipLabel: { color: dark ? color.tint : '#1565C0', fontFamily: theme.fonts.medium },
  };
}

const day = materials(false);
const night = materials(true);
// The preference applies to the whole mobile stack, including deep links.
export function useSoftUI() {
  const desktop = useIsDesktopWeb();
  const dark = useSyncExternalStore(subscribe, () => darkMode, () => false);
  return !desktop && dark ? night : day;
}

// A full screen can have hundreds of styles shared by all its rows.
const nightStyles = new WeakMap<object, object>();
const dayStyles = new WeakMap<object, object>();

// Resolve the existing shared colour roles separately for text and fills.
// White labels on accent buttons must remain white in both themes.
function resolveStyles<T extends Record<string, object>>(sheet: T, soft: typeof day): T {
  const cache = soft.dark ? nightStyles : dayStyles;
  const cached = cache.get(sheet);
  if (cached) return cached as T;
  const ink: Record<string, string> = {
    '#824507': soft.amber, '#1C2439': soft.text, '#5A6785': soft.muted,
    '#526175': soft.muted, '#315978': soft.muted, '#064F8B': soft.link,
    [color.text]: soft.text, [color.textMuted]: soft.muted, '#666666': soft.muted, '#8A93A0': soft.muted,
    [color.accent]: soft.link, '#08599B': soft.link, '#28724B': soft.green, '#9A631A': soft.amber, '#BE4444': soft.red,
  };
  const fills: Record<string, string> = {
    '#F3F6FA': soft.canvas, '#EAF0F6': soft.control, '#F2F4F7': soft.canvas, '#F8FAFC': soft.surface, '#FAFAFA': soft.surface,
    '#EDF1F6': soft.control, '#EAEFF4': soft.control, '#ECF1F6': soft.control, '#F3F6F9': soft.control,
    '#EAF1F8': soft.control, '#E6EDF5': soft.control, '#E6EBF3': soft.control, '#DCE3EC': soft.disabled.backgroundColor,
    '#EBF8F1': soft.dark ? 'rgba(74,222,128,0.12)' : '#E8F5EC',
    '#E9F4FF': soft.dark ? '#1B3854' : '#E9F4FF',
    '#E5F3FF': soft.dark ? '#1B3854' : '#E5F3FF',
    '#E8F4FF': soft.dark ? '#1B3854' : '#E8F4FF',
    '#D5EBFF': soft.dark ? '#1B3854' : '#D5EBFF',
    [color.card]: soft.surface, [color.cardGlass]: soft.track, [color.divider]: soft.dark ? soft.track : color.divider,
    '#F6F8FB': soft.surface, '#F5F7FA': soft.control, '#F3F7FB': soft.control, '#F1F4F8': soft.track,
    '#E4F2FF': soft.dark ? '#1B3854' : '#E4F2FF', '#E6F3FF': soft.dark ? '#1B3854' : '#E6F3FF',
    '#EDF5EE': soft.dark ? '#173628' : '#EDF5EE', '#FBEDED': soft.dark ? '#412329' : '#FBEDED',
  };
  if (soft.dark) {
    for (const key of ['#DAEDFF', '#DCEEFF', '#D4EAFF', '#D5E4F0', '#F3F9FF', '#EEF5FC', '#EDF4FB', '#EBF5FF', '#E9F5FF', '#E5F5FF']) fills[key] = '#1B3854';
    for (const key of ['#FFECEC', '#FFECE9', '#FFE5E5']) fills[key] = '#412329';
    for (const key of ['#F4FBF7', '#E4F6EE', '#DAF6E7']) fills[key] = '#173628';
    fills['#FFF1D8'] = fills['#FAF2E5'] = '#412F1B';
  }
  const mapped = Object.fromEntries(Object.entries(sheet).map(([name, value]) => {
    const row = { ...value } as Record<string, unknown>;
    if (typeof row.fontSize === 'number' && row.fontSize < 12) row.fontSize = 12;
    if (typeof row.color === 'string') row.color = ink[row.color] ?? row.color;
    if (typeof row.backgroundColor === 'string') row.backgroundColor = fills[row.backgroundColor] ?? row.backgroundColor;
    if (row.backgroundColor === soft.surface && /^(background|safeArea|canvas|screen|splash|overlay)$/.test(name)) {
      row.backgroundColor = soft.canvas;
    }
    for (const [key, val] of Object.entries(row)) {
      if (/^border.*Width$/.test(key)) row[key] = 0;
      if (/^(padding|margin|gap|columnGap|rowGap)/.test(key) && typeof val === 'number' && val > 0 && val <= 24) {
        row[key] = Math.max(4, Math.round(val / 4) * 4);
      }
    }
    if (/^(scrollContent|content|mobileContent|pageHeader|restrictedWrap)$/.test(name) && (row.paddingHorizontal || row.padding)) {
      row.paddingHorizontal = 16;
    }
    if (/Card$|^card$/.test(name) && row.backgroundColor === soft.surface) {
      row.borderRadius = 20;
      for (const key of ['padding', 'paddingHorizontal', 'paddingVertical']) {
        if (row[key]) row[key] = 16;
      }
    }
    if (row.boxShadow && (soft.dark || String(row.boxShadow).includes('inset'))) row.boxShadow = 'none';
    if (soft.dark && row.shadowColor) row.shadowOpacity = 0;
    return [name, row];
  })) as T;
  cache.set(sheet, mapped);
  return mapped;
}

export function useSoftScreen<T extends Record<string, object>>(sheet: T) {
  const desktop = useIsDesktopWeb();
  const soft = useSoftUI();
  const styles = useMemo(() => desktop ? sheet : resolveStyles(sheet, soft), [desktop, sheet, soft]);
  return { styles, soft, palette: desktop ? theme.colors : soft.palette };
}

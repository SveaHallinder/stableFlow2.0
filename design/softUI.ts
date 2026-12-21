import { useMemo, useSyncExternalStore } from 'react';
import { usePathname } from 'expo-router';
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
  const canvas = dark ? '#161A22' : '#F0F2F5';
  const surface = dark ? '#1C212B' : '#F6F8FA';
  const control = dark ? '#232936' : '#F7F9FB';
  const track = dark ? '#12151C' : '#EEF1F5';
  const text = dark ? '#F1F5F9' : '#111827';
  const muted = dark ? '#ACB9CC' : '#5A677A';
  const link = dark ? '#69BCFF' : color.accent;
  const amber = dark ? '#FBBF24' : '#A54C08';
  const green = dark ? '#4ADE80' : '#15703C';
  const red = dark ? '#FF9A9F' : '#AE3540';
  const line = dark ? 'rgba(210,228,255,0.10)' : 'rgba(13,39,80,0.08)';
  const pillShadow = dark
    ? '0px 10px 24px rgba(4,8,18,0.44), 0px 2px 6px rgba(4,8,18,0.25), inset 0px 1px 0px rgba(210,228,255,0.085), inset 0px -2px 6px rgba(4,8,18,0.18)'
    : '-6px -6px 14px rgba(255,255,255,0.92), 5px 6px 14px rgba(13,39,80,0.06), inset -4px -4px 10px rgba(255,255,255,0.68), inset 3px 3px 8px rgba(13,39,80,0.04)';
  const cardShadow = dark
    ? '0px 20px 36px rgba(4,8,18,0.45), 0px 6px 14px rgba(4,8,18,0.26), inset 0px 1px 0px rgba(210,228,255,0.075)'
    : '-12px -12px 26px rgba(255,255,255,0.94), 10px 12px 26px rgba(13,39,80,0.065), 3px 4px 10px rgba(13,39,80,0.035)';
  const inset = dark
    ? 'inset 0px 4px 12px rgba(4,8,18,0.68), inset 0px -1px 0px rgba(210,228,255,0.045)'
    : 'inset 5px 5px 12px rgba(13,39,80,0.095), inset -5px -5px 12px rgba(255,255,255,0.86)';
  const palette = {
    ...theme.colors, background: canvas, backgroundAlt: canvas, surface, surfaceMuted: track, surfaceTint: control,
    primaryText: text, secondaryText: muted, mutedText: muted, primary: link, accent: link, icon: text,
    warning: amber, success: green, error: red, border: line, divider: line,
  };
  return {
    palette, dark, canvas, surface, control, track, text, muted, link, amber, green, red, line,
    background: [canvas, canvas, canvas, canvas] as const,
    profile: dark ? ['#172B45', '#172130', canvas, canvas] as const : ['#E2EEF9', '#EBF2F8', canvas, canvas] as const,
    card: { backgroundColor: surface, boxShadow: cardShadow, borderWidth: 0, borderRadius: 28 },
    pill: { backgroundColor: control, boxShadow: pillShadow, borderWidth: 0, borderRadius: 32 },
    sunken: { backgroundColor: track, boxShadow: inset, borderWidth: 0, borderRadius: 28 },
    dock: { backgroundColor: surface, borderRadius: 33, boxShadow: dark ? cardShadow :
      '-8px -8px 20px rgba(255,255,255,0.88), 0px 14px 32px rgba(13,39,80,0.065), 0px 4px 10px rgba(13,39,80,0.03)' },
    blue: { backgroundColor: color.tint, borderWidth: 0, borderRadius: 30, boxShadow: dark
      ? '0px 7px 20px rgba(33,150,243,0.23), inset 0px 2px 3px rgba(166,221,255,0.45)'
      : '0px 10px 24px rgba(33,150,243,0.24), -4px -4px 12px rgba(255,255,255,0.78), inset 0px 1.5px 2px rgba(255,255,255,0.48)' },
  };
}

const day = materials(false);
const night = materials(true);
// Keep existing light-only detail screens and their shared headers in sync.
const themedRoutes = new Set(['/', '/login', '/stable-horses', '/calendar', '/feed', '/messages']);
export function useSoftUI() {
  const path = usePathname();
  const desktop = useIsDesktopWeb();
  const dark = useSyncExternalStore(subscribe, () => darkMode, () => false);
  return !desktop && dark && (themedRoutes.has(path) || path.startsWith('/horses/')) ? night : day;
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
    '#526175': soft.muted, '#315978': soft.muted, '#064F8B': soft.link,
    [color.text]: soft.text, [color.textMuted]: soft.muted, '#666666': soft.muted, '#8A93A0': soft.muted,
    [color.accent]: soft.link, '#08599B': soft.link, '#28724B': soft.green, '#9A631A': soft.amber, '#BE4444': soft.red,
  };
  const fills: Record<string, string> = {
    '#EBF8F1': soft.dark ? '#173628' : '#EBF8F1',
    '#E9F4FF': soft.dark ? '#1B3854' : '#E9F4FF',
    '#E5F3FF': soft.dark ? '#1B3854' : '#E5F3FF',
    '#E8F4FF': soft.dark ? '#1B3854' : '#E8F4FF',
    '#D5EBFF': soft.dark ? '#1B3854' : '#D5EBFF',
    [color.card]: soft.surface, [color.cardGlass]: soft.track, [color.divider]: soft.dark ? soft.track : color.divider,
    '#F6F8FB': soft.surface, '#F5F7FA': soft.control, '#F3F7FB': soft.control, '#F1F4F8': soft.track,
    '#E4F2FF': soft.dark ? '#1B3854' : '#E4F2FF', '#E6F3FF': soft.dark ? '#1B3854' : '#E6F3FF',
    '#EDF5EE': soft.dark ? '#173628' : '#EDF5EE', '#FBEDED': soft.dark ? '#412329' : '#FBEDED',
  };
  const mapped = Object.fromEntries(Object.entries(sheet).map(([name, value]) => {
    const row = { ...value } as Record<string, unknown>;
    if (typeof row.color === 'string') row.color = ink[row.color] ?? row.color;
    if (typeof row.backgroundColor === 'string') row.backgroundColor = fills[row.backgroundColor] ?? row.backgroundColor;
    if (row.borderColor === color.divider) row.borderColor = soft.line;
    if (row.borderBottomColor === color.divider) row.borderBottomColor = soft.line;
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

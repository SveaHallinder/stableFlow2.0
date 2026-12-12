import { Platform } from 'react-native';

type HapticStyle = 'light' | 'medium' | 'success';

let hapticsModule: typeof import('expo-haptics') | null | undefined;

async function loadHaptics() {
  if (hapticsModule !== undefined) return hapticsModule;
  if (Platform.OS === 'web') {
    hapticsModule = null;
    return null;
  }
  try {
    hapticsModule = await import('expo-haptics');
    return hapticsModule;
  } catch {
    hapticsModule = null;
    return null;
  }
}

/**
 * Light haptic feedback for primary 1-tap actions (Klart / Ta pass).
 * No-ops on web, tests, and when expo-haptics is unavailable.
 */
export async function triggerHaptic(style: HapticStyle = 'light') {
  try {
    const Haptics = await loadHaptics();
    if (!Haptics) return;
    if (style === 'success') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    }
    await Haptics.impactAsync(
      style === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
    );
  } catch {
    // Intentionally ignored — haptics must never break the action path.
  }
}

export function triggerHapticSafe(style: HapticStyle = 'light') {
  void triggerHaptic(style);
}

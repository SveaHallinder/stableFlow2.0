import { useSoftScreen } from '@/design/softUI';
import { MotionButton } from '@/components/Motion';
import React from 'react';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { ScreenHeader } from '@/components/ScreenHeader';
import { theme } from '@/components/theme';
import { radius } from '@/design/tokens';
import { useAppData } from '@/context/AppDataContext';
import { mobileUI as baseMobileUI, HeaderIconButton } from '@/components/Primitives';
import { ONBOARDING_FINISH_ROUTE, OWNER_ONBOARDING_STEPS } from '@/lib/onboarding-flow';

type OnboardingShellProps = {
  title: string;
  subtitle?: string;
  step: number;
  total: number;
  children: React.ReactNode;
  headerBack?: () => void;
  onBack?: () => void;
  onNext?: () => void;
  onSkip?: () => void;
  nextLabel?: string;
  disableNext?: boolean;
  onExit?: () => void;
  exitLabel?: string;
  allowExit?: boolean;
  showProgress?: boolean;
};

const palette = theme.colors;

export function OnboardingShell({
  title,
  subtitle,
  step,
  total,
  children,
  headerBack,
  onBack,
  onNext,
  onSkip,
  nextLabel = 'Nästa',
  disableNext,
  onExit,
  exitLabel = 'Gör senare',
  allowExit = true,
  showProgress = true,
}: OnboardingShellProps) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const { styles: mobileUI } = useSoftScreen(baseMobileUI);
  const router = useRouter();
  const { actions } = useAppData();
  const progress = Math.min(1, Math.max(1, step) / Math.max(1, total)) * 100;
  const showExit = Boolean(onExit || allowExit);
  const showFooter = Boolean(onNext || onBack || onSkip);
  const exitAriaLabel = exitLabel === 'Gör senare' ? 'Stäng onboarding' : exitLabel;
  const mobile = !useIsDesktopWeb();
  const exitRoute = ONBOARDING_FINISH_ROUTE;

  const handleExit = React.useCallback(() => {
    if (onExit) {
      onExit();
      return;
    }
    if (!allowExit) {
      return;
    }
    const result = actions.setOnboardingDismissed(true);
    if (!result.success) {
      return;
    }
    router.replace(exitRoute);
  }, [actions, allowExit, exitRoute, onExit, router]);

  return (
    <View style={styles.background}>
      <SafeAreaView style={[styles.safeArea, mobile && mobileUI.canvas]}>
        <ScreenHeader
          title={headerBack ? title : mobile ? 'Kom igång' : 'Onboarding'}
          left={headerBack ? (
            <HeaderIconButton accessibilityLabel="Tillbaka" onPress={headerBack} disabled={disableNext}>
              <Feather name="arrow-left" size={20} color={palette.primaryText} />
            </HeaderIconButton>
          ) : undefined}
          showLogo={false}
          showSearch={false}
          right={
            showExit ? (
              <HeaderIconButton
                accessibilityRole="button"
                accessibilityLabel={exitAriaLabel}
                onPress={handleExit}
                style={styles.exitIconButton}
              >
                <Feather name="x" size={18} color={palette.secondaryText} />
              </HeaderIconButton>
            ) : null
          }
        />
        <ScrollView contentContainerStyle={[styles.content, mobile && { paddingHorizontal: 16, paddingTop: 16 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.stack}>
            <View style={styles.main}>
              <View style={[styles.header, mobile && { gap: 12 }]}>
                {showProgress ? (
                  <Text style={[styles.stepLabel, mobile && styles.mobileStep]}>Steg {step} av {total}{total === 4 ? ` · ${OWNER_ONBOARDING_STEPS[step - 1]}` : ''}</Text>
                ) : null}
                {!headerBack ? <Text style={[styles.title, mobile && styles.mobileTitle]}>{title}</Text> : null}
                {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                {showProgress ? (
                  <View accessibilityRole="progressbar" accessibilityLabel="Onboarding" accessibilityValue={{ min: 0, max: total, now: step }} style={[styles.progressTrack, mobile && styles.mobileTrack]}>
                    <View style={[styles.progressFill, mobile && { backgroundColor: palette.primary }, { width: `${progress}%` }]} />
                  </View>
                ) : null}
              </View>

              <View style={styles.body}>{children}</View>

              {showFooter ? (
                <View style={styles.footer}>
                  <View style={styles.footerRow}>
                    {onBack ? (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Tillbaka" style={styles.secondaryButton} onPress={onBack} activeOpacity={0.85}>
                        <Text style={styles.secondaryLabel}>Tillbaka</Text>
                      </TouchableOpacity>
                    ) : null}
                    {onSkip ? (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Hoppa över" style={styles.ghostButton} onPress={onSkip} activeOpacity={0.85}>
                        <Text style={styles.ghostLabel}>Hoppa över</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  {onNext ? (
                    <MotionButton
                      accessibilityRole="button"
                      accessibilityLabel={nextLabel}
                      accessibilityState={{ disabled: Boolean(disableNext) }}
                      style={[styles.primaryButton, mobile && mobileUI.primary, disableNext && styles.primaryButtonDisabled]}
                      onPress={onNext}
                      activeOpacity={0.9}
                      disabled={disableNext}
                    >
                      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.primaryLabel, mobile && mobileUI.primaryLabel]}>{nextLabel}</Text>
                    </MotionButton>
                  ) : null}
                </View>
              ) : null}
            </View>
            {showExit ? (
              <View style={styles.exitFooter}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={exitLabel}
                  style={styles.exitButton}
                  onPress={handleExit}
                  activeOpacity={0.85}
                >
                  <Text style={styles.exitButtonLabel}>{exitLabel}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  mobileTitle: { fontSize: 23, letterSpacing: -0.5, lineHeight: 30 },
  mobileStep: { textTransform: 'none', color: palette.primary },
  mobileTrack: { height: 4, backgroundColor: '#EAF1F8' },
  background: { flex: 1, backgroundColor: palette.background },
  safeArea: { flex: 1, backgroundColor: palette.background },
  content: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 32, flexGrow: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  stack: { flexGrow: 1, justifyContent: 'space-between', gap: 24 },
  main: { gap: 24 },
  header: { gap: 8 },
  stepLabel: { fontSize: 12, color: palette.secondaryText, textTransform: 'uppercase', letterSpacing: 0.4 },
  title: { fontSize: 30, fontFamily: 'Inter-Medium', color: palette.primaryText, letterSpacing: -0.8, lineHeight: 36 },
  subtitle: { fontSize: 15, color: palette.secondaryText, lineHeight: 20 },
  progressTrack: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceMuted,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: palette.primaryText,
    borderRadius: radius.full,
  },
  body: { gap: 16 },
  footer: { gap: 16, marginTop: 8 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  exitIconButton: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 0,
    borderColor: palette.border,
  },
  exitFooter: {
    alignItems: 'center',
    paddingTop: 16,
    paddingBottom: 8,
  },
  exitButton: { minHeight: 48,
    width: '100%',
    paddingVertical: 16,
    borderRadius: radius.full,
    alignItems: 'center',
    borderWidth: 0,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  exitButtonLabel: {
    color: palette.primaryText,
    fontWeight: '500',
    fontSize: 14,
  },
  primaryButton: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    minHeight: 56,
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  primaryButtonDisabled: {
    opacity: 0.5,
  },
  primaryLabel: { color: palette.primaryText, fontWeight: '500', fontSize: 16},
  secondaryButton: {
    minHeight: 48, justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceMuted,
  },
  secondaryLabel: { color: palette.primaryText, fontWeight: '500' },
  ghostButton: {
    minHeight: 48, justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: radius.full,
  },
  ghostLabel: { color: palette.secondaryText, fontWeight: '500' },
});

import { useSoftScreen } from '@/design/softUI';
import React from 'react';
import { BlueFill, ModeSwitch } from '@/components/SoftControls';
import Svg, { Circle } from 'react-native-svg';
import {
  ActivityIndicator,
  Animated,
  StatusBar,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { MotionButton, Reveal, SegmentTrack, useFieldShake } from '@/components/Motion';
import Logo from '@/assets/images/figma/logo.svg';
import { theme } from '@/components/theme';
import { Card } from '@/components/Primitives';
import { PRIMARY_SESSION_MUTATION_UNSUPPORTED_MESSAGE, PrimarySessionMutationUnsupportedError, supabase, supabaseConfig, withPrimarySessionMutation } from '@/lib/supabase';
import {
  savePendingJoinCode,
  savePendingOwnerStable,
  clearPendingOwnerStable,
} from '@/lib/pendingAuth';
import { generateId } from '@/lib/ids';
import { authRedirectUrl } from '@/lib/authRedirect';
import { useToast } from '@/components/ToastProvider';
import { radius } from '@/design/tokens';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { PRIVACY_POLICY_URL, SUPPORT_URL } from '@/lib/legalLinks';

const palette = theme.colors;

type AuthMode = 'login' | 'signup';
type SignupIntent = 'create' | 'join';

function signupErrorMessage(error: { code?: string; status?: number; message?: string }, intent: SignupIntent) {
  console.warn('[auth signup] Kunde inte skapa konto', { intent, code: error.code, status: error.status });
  if (error.code === 'over_email_send_rate_limit') {
    return 'För många bekräftelsemejl har skickats. Vänta en stund innan du försöker skapa konto igen.';
  }
  if (error.status === 429) {
    return 'För många försök. Vänta en stund innan du försöker skapa konto igen.';
  }
  return error.message === 'Network request failed'
    ? 'Kan inte nå servern. Kontrollera din internetanslutning.'
    : 'Kunde inte skapa konto. Kontrollera uppgifterna och försök igen.';
}

export default function AuthScreen() {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const router = useRouter();
  const toast = useToast();
  const isDesktop = useIsDesktopWeb();
  const { height, width } = useWindowDimensions();
  const smallPhone = !isDesktop && height < 720;
  const [mode, setMode] = React.useState<AuthMode>('login');
  const [signupIntent, setSignupIntent] = React.useState<SignupIntent>('create');
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [inviteCode, setInviteCode] = React.useState('');
  const [stableName, setStableName] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  // When signup needs email confirmation, we show a dedicated panel instead of
  // stranding the user on the login form.
  const [pendingConfirmEmail, setPendingConfirmEmail] = React.useState<string | null>(null);
  const [resending, setResending] = React.useState(false);
  const [confirmationCode, setConfirmationCode] = React.useState('');
  const [verifyingCode, setVerifyingCode] = React.useState(false);

  const roleHintLines =
    signupIntent === 'create'
      ? [
          'Du skapar ditt eget stall och blir ägare.',
          'Du bjuder in personal och hästägare efteråt.',
        ]
      : [
          'Använd samma e-postadress som i inbjudan.',
          'Har du en stallkod kan du ange den nedan.',
        ];

  React.useEffect(() => {
    if (mode === 'login') {
      setInviteCode('');
      setStableName('');
    }
  }, [mode]);

  const { shake: shakeEmail, style: emailMotion } = useFieldShake();
  const { shake: shakePassword, style: passwordMotion } = useFieldShake();
  const canSubmit =
    mode === 'login'
      ? email.trim().length > 0 && password.trim().length > 0
      : name.trim().length > 0 &&
        email.trim().length > 0 &&
        password.trim().length > 0 &&
        (signupIntent === 'create'
          ? stableName.trim().length > 0
          : true);

  const handleSubmit = React.useCallback(async () => {
    if (!canSubmit) {
      toast.showToast('Fyll i alla fält.', 'error');
      return;
    }
    if (submitting) {
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      shakeEmail();
      toast.showToast('Ange en giltig e-postadress.', 'error');
      return;
    }
    if (password.length < 8) {
      shakePassword();
      toast.showToast('Lösenordet måste vara minst 8 tecken.', 'error');
      return;
    }
    if (!supabaseConfig.isConfigured) {
      toast.showToast('Supabase är inte konfigurerad. Starta om Expo och kontrollera .env.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const trimmedEmail = email.trim();
      const trimmedName = name.trim();
      const trimmedInviteCode = inviteCode.trim().toUpperCase();
      const trimmedStableName = stableName.trim();
      if (mode === 'login') {
        const { error } = await withPrimarySessionMutation(() => supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        }));
        if (error) {
          if (error.code === 'email_not_confirmed') {
            setPendingConfirmEmail(trimmedEmail);
          }
          const message =
            error.code === 'email_not_confirmed'
              ? 'Bekräfta din e-post med koden eller länken i mejlet.'
              : error.status === 0 || (error.status ?? 0) >= 500 || error.name === 'AuthRetryableFetchError'
              ? 'Kan inte nå servern. Kontrollera din internetanslutning.'
              : 'Fel e-post eller lösenord.';
          toast.showToast(message, 'error');
        } else {
          toast.showToast('Välkommen!', 'success');
        }
        setSubmitting(false);
        return;
      }

      // Self-serve owner signup: no invite code. We stash the new stable so it is
      // created (with an owner membership) on the first authenticated hydration,
      // then the onboarding wizard takes over to finish resources/horses.
      if (signupIntent === 'create') {
        const stableId = generateId();
        // Persist BEFORE signUp (so the immediate-session hydration finds it without a
        // race) and bind it to this email. Abort if it can't be stored — otherwise we'd
        // create an account with no stable to claim.
        const stableSaved = await savePendingOwnerStable({
          id: stableId,
          name: trimmedStableName,
          email: trimmedEmail,
        });
        if (!stableSaved) {
          toast.showToast('Kunde inte förbereda stallet. Försök igen.', 'error');
          setSubmitting(false);
          return;
        }

        const { data, error } = await withPrimarySessionMutation(() => supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: authRedirectUrl('confirm'),
            data: {
              username: trimmedName,
              full_name: trimmedName,
            },
          },
        }));

        if (error) {
          await clearPendingOwnerStable();
          toast.showToast(signupErrorMessage(error, signupIntent), 'error');
          setSubmitting(false);
          return;
        }

        if (!data.user || !data.session) {
          // Email confirmation required. The pending stable is kept and created
          // on the first login after the user confirms their address.
          setPendingConfirmEmail(trimmedEmail);
          setSubmitting(false);
          return;
        }

        const profileUpdate = await supabase
          .from('profiles')
          .update({ full_name: trimmedName, username: trimmedName })
          .eq('id', data.user.id);
        if (profileUpdate.error) {
          console.warn('Kunde inte uppdatera profil', profileUpdate.error);
        }

        toast.showToast('Kontot är skapat. Nu sätter vi upp ditt stall.', 'success');
        setSubmitting(false);
        router.replace('/');
        return;
      }

      const inviteCheck = await supabase.rpc('validate_invite', {
        p_email: trimmedEmail,
        p_code: trimmedInviteCode.length > 0 ? trimmedInviteCode : null,
      });
      if (inviteCheck.error) {
        toast.showToast('Kunde inte verifiera inbjudan. Försök igen.', 'error');
        setSubmitting(false);
        return;
      }
      if (!inviteCheck.data) {
        toast.showToast('Ingen giltig inbjudan hittades. Kontrollera e-post och kod, eller be om en ny inbjudan.', 'error');
        setSubmitting(false);
        return;
      }

      // Hydration can run as soon as signUp returns a session. Store first so that
      // both immediate login and a later email confirmation claim the same draft.
      if (trimmedInviteCode && !(await savePendingJoinCode(trimmedInviteCode, trimmedEmail))) {
        toast.showToast('Kunde inte förbereda inbjudan. Dina uppgifter finns kvar. Försök igen.', 'error');
        setSubmitting(false);
        return;
      }

      const { data, error } = await withPrimarySessionMutation(() => supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: authRedirectUrl('confirm'),
          data: {
            username: trimmedName,
            full_name: trimmedName,
          },
        },
      }));

      if (error) {
        toast.showToast(signupErrorMessage(error, signupIntent), 'error');
        setSubmitting(false);
        return;
      }

      if (!data.user || !data.session) {
        setPendingConfirmEmail(trimmedEmail);
        setSubmitting(false);
        return;
      }

      const profileUpdate = await supabase
        .from('profiles')
        .update({ full_name: trimmedName, username: trimmedName })
        .eq('id', data.user.id);

      if (profileUpdate.error) {
        console.warn('Kunde inte uppdatera profil', profileUpdate.error);
      }

      // AppData hydration is the single acceptance owner. Consuming an invitation
      // here as well can mistake an already accepted invite for an invalid code.
      toast.showToast('Kontot är skapat.', 'success');
      setSubmitting(false);
      router.replace('/?tour=intro');
    } catch (error) {
      console.warn('[auth submit] Kunde inte avsluta inloggning eller kontoskapande', {
        mode, name: error instanceof Error ? error.name : 'unknown',
      });
      toast.showToast(error instanceof PrimarySessionMutationUnsupportedError
        ? PRIMARY_SESSION_MUTATION_UNSUPPORTED_MESSAGE
        : 'Kunde inte slutföra inloggning eller kontoskapande. Dina uppgifter finns kvar. Försök igen.', 'error');
    } finally {
      setSubmitting(false);
    }
  }, [
    canSubmit,
    shakeEmail,
    shakePassword,
    email,
    inviteCode,
    stableName,
    signupIntent,
    mode,
    name,
    password,
    submitting,
    toast,
    router,
  ]);

  const handleForgotPassword = React.useCallback(() => {
    router.push('/(auth)/forgot-password');
  }, [router]);

  const handleVerifyConfirmation = React.useCallback(async () => {
    if (!pendingConfirmEmail || verifyingCode || resending) return;
    const token = confirmationCode.trim();
    if (!/^\d{6}$/.test(token)) {
      toast.showToast('Ange den sexsiffriga bekräftelsekoden från mejlet.', 'error');
      return;
    }
    setVerifyingCode(true);
    try {
      const { data, error } = await withPrimarySessionMutation(() => supabase.auth.verifyOtp({
        email: pendingConfirmEmail,
        token,
        type: 'email',
      }));
      if (error || !data.session) {
        console.warn('[auth confirm] Kunde inte bekräfta e-post', { code: error?.code, status: error?.status });
        toast.showToast(error?.status === 429
          ? 'För många försök. Vänta en stund innan du provar koden igen.'
          : error?.code === 'otp_expired'
          ? 'Koden är ogiltig eller har gått ut. Kontrollera koden eller skicka ett nytt mejl.'
          : 'Kunde inte bekräfta din e-post. Kontrollera koden och försök igen.', 'error');
        return;
      }
      // Auth hydration claims the email-bound stable or invitation already saved
      // before signup. Never accept an invitation a second time here.
      setConfirmationCode('');
      setPendingConfirmEmail(null);
      toast.showToast('Din e-post är bekräftad.', 'success');
      router.replace('/');
    } catch (error) {
      console.warn('[auth confirm] Kunde inte slutföra bekräftelsen', {
        name: error instanceof Error ? error.name : 'unknown',
      });
      toast.showToast(error instanceof PrimarySessionMutationUnsupportedError
        ? PRIMARY_SESSION_MUTATION_UNSUPPORTED_MESSAGE
        : 'Kunde inte bekräfta din e-post. Dina uppgifter finns kvar. Försök igen.', 'error');
    } finally {
      setVerifyingCode(false);
    }
  }, [pendingConfirmEmail, confirmationCode, verifyingCode, resending, toast, router]);

  const handleResendConfirmation = React.useCallback(async () => {
    if (!pendingConfirmEmail || resending || verifyingCode) {
      return;
    }
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: pendingConfirmEmail,
        options: { emailRedirectTo: authRedirectUrl('confirm') },
      });
      if (error) {
        toast.showToast('Kunde inte skicka igen. Försök om en stund.', 'error');
      } else {
        toast.showToast('Bekräftelsemejl skickat igen.', 'success');
      }
      setResending(false);
    } catch (error) {
      console.warn('[auth resend] Kunde inte skicka bekräftelse igen', {
        name: error instanceof Error ? error.name : 'unknown',
      });
      toast.showToast('Kunde inte skicka igen. Försök om en stund.', 'error');
    } finally {
      setResending(false);
    }
  }, [pendingConfirmEmail, resending, verifyingCode, toast]);

  const handleBackToLogin = React.useCallback(() => {
    setPendingConfirmEmail(null);
    setConfirmationCode('');
    setMode('login');
    setPassword('');
  }, []);

  const modeLabel = mode === 'login' ? 'Logga in' : 'Skapa konto';

  const heroFeatures = [
    'Schema och pass i realtid',
    'Ridhus, ridpass och hagar',
    'Roller och behörigheter per stall',
  ];

  const heroPanel = !isDesktop ? (
    <View style={styles.masthead}>
      <StatusBar barStyle={soft.dark ? "light-content" : "dark-content"} />
      <View style={[soft.selected, styles.brandTile]}><Logo width={22} height={25} /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.brandName}>StableFlow</Text>
        <Text style={styles.brandMeta}>Allt kring stallet</Text>
      </View>
      <ModeSwitch />
    </View>
  ) : (
    <View style={[styles.heroCard, styles.heroCardDesktop]}>
      <View style={styles.heroHeader}>
        <View style={[styles.heroLogoWrap, isDesktop && styles.heroLogoWrapDesktop]}>
          <Logo width={48} height={52} />
        </View>
        <View style={styles.heroText}>
          <Text style={[styles.heroTitle, isDesktop && styles.heroTitleDesktop]}>StableFlow</Text>
          <Text style={[styles.heroSubtitle, isDesktop && styles.heroSubtitleDesktop]}>
            Allt kring stallet, samlat på ett ställe.
          </Text>
        </View>
      </View>
      {isDesktop ? (
        <View style={styles.heroList}>
          {heroFeatures.map((item) => (
            <View key={item} style={styles.heroListItem}>
              <Feather name="check" size={18} color={palette.primary} />
              <Text style={styles.heroListText}>
                {item}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {isDesktop ? (
        <Text style={styles.heroFooter}>
          Logga in eller skapa konto för att fortsätta.
        </Text>
      ) : null}
    </View>
  );

  const inactive = !canSubmit || submitting;
  const formCard = (
    <Card elevated style={[styles.card, isDesktop ? styles.cardDesktop : [soft.card, styles.mobileCard, smallPhone && { paddingHorizontal: 16, paddingVertical: 16, gap: 12 }]]}>
      <SegmentTrack index={mode === 'login' ? 0 : 1} count={2} style={styles.modeRow}>
        {(['login', 'signup'] as const).map((id) => {
          const active = mode === id;
          return (
            <TouchableOpacity
              key={id}
              onPress={() => setMode(id)}
              style={styles.modeChip}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={id === 'login' ? 'Logga in' : 'Skapa konto'}
              accessibilityState={{ selected: active }}
            >
              <Text
                style={[
                  styles.modeChipText,
                  active && styles.modeChipTextActive,
                ]}
              >
                {id === 'login' ? 'Logga in' : 'Skapa konto'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </SegmentTrack>

      <Reveal key={mode} offset={mode === 'signup' ? 32 : -32} style={[styles.formBody, !isDesktop && { gap: 14 }]}>
        {!isDesktop && mode === 'login' && (
          <View style={styles.welcome}>
            <View style={[soft.sunken, styles.well, smallPhone && styles.smallWell]}>
              <Svg width="100%" height="100%" viewBox="0 0 112 112" style={StyleSheet.absoluteFill}>
                <Circle cx={56} cy={56} r={48} stroke={soft.line} strokeWidth={5} fill="none" />
                <Circle cx={56} cy={56} r={48} stroke="#2196F3" strokeWidth={5} strokeLinecap="round"
                  strokeDasharray={[email && password ? 301 : email ? 225 : 158, 302]} transform="rotate(-90 56 56)" fill="none" />
              </Svg>
              <View style={[soft.selected, styles.medallion, smallPhone && { width: 48 }]}>
                <Logo width={smallPhone ? 22 : 26} height={smallPhone ? 25 : 29} />
              </View>
            </View>
            <Text accessibilityRole="header" style={styles.welcomeTitle}>Välkommen tillbaka</Text>
            <Text style={styles.brandMeta}>Logga in med e-post och lösenord</Text>
          </View>
        )}
        {(isDesktop || mode === 'signup') && <View style={styles.formHeader}>
          {isDesktop && <Text style={[styles.title, styles.titleDesktop]}>{modeLabel}</Text>}
          {mode === 'signup' ? (
            <Text style={styles.helperText}>
              {signupIntent === 'create'
                ? 'Starta ett nytt stall och bli ägare.'
                : 'Gå med med din inbjudna e-postadress eller en stallkod.'}
            </Text>
          ) : null}
        </View>}

        {mode === 'signup' ? (
          <SegmentTrack index={signupIntent === 'create' ? 0 : 1} count={2} style={styles.modeRow}>
            {(['create', 'join'] as const).map((id) => {
              const active = signupIntent === id;
              return (
                <TouchableOpacity
                  key={id}
                  onPress={() => setSignupIntent(id)}
                  style={styles.modeChip}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={id === 'create' ? 'Skapa eget stall' : 'Har inbjudningskod'}
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.modeChipText,
                      active && styles.modeChipTextActive,
                    ]}
                  >
                    {id === 'create' ? 'Skapa stall' : 'Har inbjudan'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </SegmentTrack>
        ) : null}

        {mode === 'signup' ? (
          <View style={[styles.field, !isDesktop && { gap: 6 }]}>
            <Text style={styles.label}>Namn</Text>
            <Animated.View style={[styles.inputRow, !isDesktop && [soft.sunken, styles.mobileInput]]}>
              <Feather name="user" size={18} color={palette.secondaryText} />
              <TextInput
                accessibilityLabel="Namn"
                value={name}
                onChangeText={setName}
                placeholder="För- och efternamn"
                placeholderTextColor={palette.secondaryText}
                style={[styles.input, !isDesktop && { minHeight: 48 }]}
              />
            </Animated.View>
          </View>
        ) : null}

        {mode === 'signup' ? (
          <View style={[styles.field, !isDesktop && { gap: 6 }]}>
            <View style={styles.roleHint}>
              <Text style={styles.roleHintTitle}>Så funkar det</Text>
              {roleHintLines.map((line) => (
                <View key={line} style={styles.roleHintRow}>
                  <Feather name="check" size={16} color={palette.primary} />
                  <Text style={styles.roleHintText}>{line}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {mode === 'signup' && signupIntent === 'create' ? (
          <View style={[styles.field, !isDesktop && { gap: 6 }]}>
            <Text style={styles.label}>Stallets namn</Text>
            <Animated.View style={[styles.inputRow, !isDesktop && [soft.sunken, styles.mobileInput]]}>
              <Feather name="home" size={18} color={palette.secondaryText} />
              <TextInput
                accessibilityLabel="Stallets namn"
                value={stableName}
                onChangeText={setStableName}
                placeholder="T.ex. Soltorps Ridklubb"
                placeholderTextColor={palette.secondaryText}
                style={[styles.input, !isDesktop && { minHeight: 48 }]}
              />
            </Animated.View>
          </View>
        ) : null}

        {mode === 'signup' && signupIntent === 'join' ? (
          <View style={[styles.field, !isDesktop && { gap: 6 }]}>
            <Text style={styles.label}>Inbjudningskod (valfri vid mejlinbjudan)</Text>
            <Animated.View style={[styles.inputRow, !isDesktop && [soft.sunken, styles.mobileInput]]}>
              <Feather name="key" size={18} color={palette.secondaryText} />
              <TextInput
                accessibilityLabel="Inbjudningskod"
                value={inviteCode}
                onChangeText={setInviteCode}
                placeholder="Kod från admin"
                placeholderTextColor={palette.secondaryText}
                style={[styles.input, !isDesktop && { minHeight: 48 }]}
                autoCapitalize="characters"
              />
            </Animated.View>
          </View>
        ) : null}

        <View style={[styles.field, !isDesktop && { gap: 6 }]}>
          <Text style={[styles.label, !isDesktop && styles.fieldTitle]}>E-post</Text>
          <Animated.View style={[styles.inputRow, !isDesktop && [soft.sunken, styles.mobileInput], emailMotion]}>
            <Feather name="mail" size={18} color={palette.secondaryText} />
            <TextInput
              accessibilityLabel="E-post"
              value={email}
              onChangeText={setEmail}
              placeholder="namn@exempel.se"
              placeholderTextColor={palette.secondaryText}
              style={[styles.input, !isDesktop && { minHeight: 48 }]}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </Animated.View>
        </View>

        <View style={[styles.field, !isDesktop && { gap: 6 }]}>
          <Text style={[styles.label, !isDesktop && styles.fieldTitle]}>Lösenord</Text>
          <Animated.View style={[styles.inputRow, !isDesktop && [soft.sunken, styles.mobileInput], passwordMotion]}>
            <Feather name="lock" size={18} color={palette.secondaryText} />
            <TextInput
              accessibilityLabel="Lösenord"
              value={password}
              onChangeText={setPassword}
              placeholder="Minst 8 tecken"
              placeholderTextColor={palette.secondaryText}
              style={[styles.input, !isDesktop && { minHeight: 48 }]}
              secureTextEntry
            />
          </Animated.View>
          {mode === 'login' ? (
            <TouchableOpacity
              style={[styles.forgotPasswordLink, !isDesktop && { alignSelf: 'center', minHeight: 44 }]}
              onPress={handleForgotPassword}
              activeOpacity={0.85}
              accessibilityRole="link"
              accessibilityLabel="Glömt lösenord"
            >
              <Text style={styles.forgotPasswordText}>Glömt lösenord?</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <MotionButton
          style={[
            styles.primaryButton, isDesktop ? inactive && styles.primaryButtonDisabled : [inactive ? soft.disabled : soft.blue, styles.mobileSubmit],
          ]}
          onPress={handleSubmit}
          activeOpacity={0.9}
          disabled={!canSubmit || submitting}
          accessibilityRole="button"
          accessibilityLabel={mode === 'login' ? 'Logga in' : 'Skapa konto'}
          accessibilityState={{ disabled: !canSubmit || submitting }}
        >
          {!isDesktop && !inactive && <BlueFill radius={22} />}
          {submitting && <ActivityIndicator size="small" color={palette.inverseText} />}
          <Text numberOfLines={1} style={[styles.primaryButtonText, !isDesktop && inactive && { color: soft.muted }]}>
            {submitting ? 'Jobbar...' : modeLabel}
          </Text>
          {!isDesktop && !submitting && <Feather name="arrow-right" size={18} color={inactive ? soft.muted : "#fff"} />}
        </MotionButton>

        {(isDesktop || mode === 'signup') && <Text style={[styles.footerText, !isDesktop && { textAlign: 'center', color: soft.muted }]}>
          {mode === 'login'
            ? 'Har du inget konto? Skapa ett ovan.'
            : 'Har du redan konto? Välj Logga in.'}
        </Text>}

        <Text style={[styles.footerText, !isDesktop && { textAlign: 'center', color: soft.muted }]}>
          {mode === 'signup' ? 'Genom att skapa konto godkänner du vår ' : 'Läs vår '}
          <Text accessibilityRole="link" style={styles.legalLink} onPress={() => { void Linking.openURL(PRIVACY_POLICY_URL); }}>integritetspolicy</Text>
          {' · '}
          <Text accessibilityRole="link" style={styles.legalLink} onPress={() => { void Linking.openURL(SUPPORT_URL); }}>Support</Text>
        </Text>
      </Reveal>
    </Card>
  );

  const confirmCard = (
    <Card elevated style={[styles.card, isDesktop ? styles.cardDesktop : [soft.card, styles.mobileCard, smallPhone && { paddingHorizontal: 16, paddingVertical: 16, gap: 12 }]]}>
      <View style={styles.formHeader}>
        <Text style={[styles.title, isDesktop && styles.titleDesktop]}>Bekräfta din e-post</Text>
        <Text style={styles.helperText}>
          {`Ange koden från mejlet till ${pendingConfirmEmail ?? 'din e-post'} för att aktivera kontot. Om mejlet innehåller en bekräftelselänk kan du även öppna den och sedan logga in.`}
        </Text>
      </View>
      <Animated.View style={[styles.inputRow, !isDesktop && [soft.sunken, styles.mobileInput]]}>
        <Feather name="hash" size={18} color={palette.secondaryText} />
        <TextInput
          style={[styles.input, !isDesktop && { minHeight: 48 }]}
          value={confirmationCode}
          onChangeText={value => setConfirmationCode(value.replace(/\D/g, ''))}
          placeholder="Sexsiffrig bekräftelsekod"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          editable={!verifyingCode && !resending}
          accessibilityLabel="Bekräftelsekod"
        />
      </Animated.View>
      <TouchableOpacity
        style={[
          styles.primaryButton, !isDesktop && [soft.blue, styles.mobileSubmit],
          (verifyingCode || resending || confirmationCode.length !== 6) && styles.primaryButtonDisabled,
        ]}
        onPress={handleVerifyConfirmation}
        activeOpacity={0.9}
        disabled={verifyingCode || resending || confirmationCode.length !== 6}
        accessibilityRole="button"
        accessibilityLabel="Bekräfta e-post"
        accessibilityState={{ disabled: verifyingCode || resending || confirmationCode.length !== 6 }}
      >
        <Text style={styles.primaryButtonText}>
          {verifyingCode ? 'Bekräftar...' : 'Bekräfta e-post'}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[
          styles.primaryButton, !isDesktop && [soft.blue, styles.mobileSubmit],
          styles.secondaryButton,
          (resending || verifyingCode) && styles.primaryButtonDisabled,
        ]}
        onPress={handleResendConfirmation}
        activeOpacity={0.9}
        disabled={resending || verifyingCode}
        accessibilityRole="button"
        accessibilityLabel="Skicka bekräftelsemejl igen"
        accessibilityState={{ disabled: resending || verifyingCode }}
      >
        <Text style={styles.legalLink}>
          {resending ? 'Skickar...' : 'Skicka igen'}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.backLink}
        onPress={handleBackToLogin}
        disabled={verifyingCode || resending}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Till inloggning"
      >
        <Text style={[styles.footerText, !isDesktop && { textAlign: 'center', color: soft.muted }]}>
          Till inloggning
        </Text>
      </TouchableOpacity>
    </Card>
  );

  return (
    <Reveal style={[styles.background, !isDesktop && { backgroundColor: soft.canvas }]}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.container, !isDesktop && { backgroundColor: soft.canvas }]}
        >
          <ScrollView
            contentContainerStyle={[styles.content, isDesktop ? styles.contentDesktop : { paddingHorizontal: width < 360 ? 16 : 20, paddingTop: smallPhone ? 10 : 22 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {isDesktop ? (
              <View style={styles.desktopLayout}>
                {heroPanel}
                {pendingConfirmEmail ? confirmCard : formCard}
              </View>
            ) : (
              <>
                {heroPanel}
                {pendingConfirmEmail ? confirmCard : formCard}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Reveal>
  );
}

const baseStyles = StyleSheet.create({
  background: { flex: 1, backgroundColor: palette.background },
  safeArea: { flex: 1 },
  container: { flex: 1, backgroundColor: palette.background },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 48, alignItems: 'center' },
  contentDesktop: { justifyContent: 'center', padding: 48 },
  desktopLayout: { flexDirection: 'row', width: '100%', maxWidth: 1040, alignItems: 'center' },
  heroCard: { width: '100%', maxWidth: 480, paddingVertical: 32, paddingHorizontal: 8 },
  masthead: { width: '100%', maxWidth: 480, flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 22 },
  brandTile: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontFamily: theme.fonts.medium, fontSize: 17, color: palette.primaryText, letterSpacing: -0.5 },
  brandMeta: { fontFamily: theme.fonts.regular, fontSize: 13, lineHeight: 19, color: palette.secondaryText },
  welcome: { alignItems: 'center', gap: 5 },
  well: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center', borderRadius: 56, marginBottom: 10 },
  smallWell: { width: 64, height: 64, marginBottom: 4 },
  medallion: { width: 56, aspectRatio: 1, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  welcomeTitle: { fontFamily: theme.fonts.medium, fontSize: 20, lineHeight: 24, letterSpacing: -0.4, color: palette.primaryText },
  fieldTitle: { paddingLeft: 6, fontSize: 12, lineHeight: 16 },
  mobileCard: { paddingHorizontal: 20, paddingVertical: 22, borderRadius: 28, gap: 20 },
  mobileInput: { borderRadius: 16, paddingHorizontal: 16 },
  mobileSubmit: { minHeight: 48, borderRadius: 22 },
  heroCardDesktop: {
    flex: 1, maxWidth: 600, backgroundColor: palette.surfaceTint,
    paddingHorizontal: 48, paddingVertical: 48, paddingRight: 88,
    borderRadius: 24, minHeight: 520, justifyContent: 'center', gap: 48,
  },
  heroHeader: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  heroLogoWrap: { width: 48 },
  heroLogoWrapDesktop: { width: 56 },
  heroText: { flex: 1, gap: 8 },
  heroTitle: { fontFamily: theme.fonts.medium, color: palette.primaryText, fontSize: 32, lineHeight: 40, letterSpacing: -1 },
  heroTitleDesktop: { fontSize: 40, lineHeight: 48 },
  heroSubtitle: { fontSize: 14, lineHeight: 20, color: palette.secondaryText, fontFamily: theme.fonts.medium },
  heroSubtitleDesktop: { fontSize: 16, lineHeight: 24 },
  heroList: { gap: 24 },
  heroListItem: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  heroListText: { color: palette.secondaryText, fontFamily: theme.fonts.medium, fontSize: 16, flex: 1 },
  heroFooter: { fontSize: 14, lineHeight: 24, color: palette.mutedText },
  card: { width: '100%', maxWidth: 480, gap: 24, padding: 16, overflow: 'visible' },
  cardDesktop: { padding: 32, marginLeft: -48 },
  modeRow: { backgroundColor: palette.surfaceMuted },
  modeChip: { flex: 1, justifyContent: 'center', alignItems: 'center', minHeight: 48 },
  modeChipText: { color: palette.secondaryText, fontSize: 14, fontFamily: theme.fonts.medium },
  modeChipTextActive: { color: palette.primaryText, fontFamily: theme.fonts.medium },
  formBody: { gap: 16 },
  formHeader: { gap: 8 },
  title: { fontSize: 24, lineHeight: 32, color: palette.primaryText, fontFamily: theme.fonts.medium, letterSpacing: -0.5 },
  titleDesktop: { fontSize: 32, lineHeight: 40 },
  helperText: { ...theme.typography.bodySm },
  field: { gap: 8 },
  label: { fontSize: 14, lineHeight: 20, color: palette.secondaryText, fontFamily: theme.fonts.medium },
  inputRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16,
    backgroundColor: palette.surfaceMuted, borderRadius: radius.xs, borderWidth: 1, borderColor: palette.border,
  },
  input: { flex: 1, minWidth: 0, minHeight: 54, fontFamily: theme.fonts.regular, fontSize: 16, color: palette.primaryText },
  roleHint: { gap: 8 },
  roleHintTitle: { ...theme.typography.title },
  roleHintRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  roleHintText: { ...theme.typography.bodySm, flex: 1 },
  primaryButton: {
    minHeight: 56, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.primary, borderRadius: radius.xs,
  },
  primaryButtonDisabled: { opacity: 0.5 },
  primaryButtonText: { fontSize: 16, fontFamily: theme.fonts.medium, color: palette.inverseText },
  secondaryButton: { backgroundColor: 'transparent' },
  legalLink: { color: palette.primaryText, fontFamily: theme.fonts.medium, textDecorationLine: 'underline' },
  footerText: { ...theme.typography.bodySm },
  backLink: { minHeight: 48, justifyContent: 'center' },
  forgotPasswordLink: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' },
  forgotPasswordText: { ...theme.typography.bodySm, fontFamily: theme.fonts.medium, color: palette.primary },
});

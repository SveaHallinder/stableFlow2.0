import React from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { assertPrimarySessionMutationSupported, clearDeletedAccountSession, markDeletedAccountSession, supabase, withPrimarySessionMutation } from '@/lib/supabase';
import { deregisterPushToken } from '@/lib/notifications';
import { retryPushRegistration } from '@/hooks/usePushNotifications';
import { createQaDemoSession, isQaDemoMode } from '@/lib/qaDemo';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  initializationError: string | null;
  retryInitialization: () => void;
  signOut: () => Promise<boolean>;
  finishAccountDeletion: (userId: string) => Promise<boolean>;
  pendingAccountDeletionId: string | null;
};

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [initializationError, setInitializationError] = React.useState<string | null>(null);
  const [initializationAttempt, setInitializationAttempt] = React.useState(0);
  const [pendingAccountDeletionId, setPendingAccountDeletionId] = React.useState<string | null>(null);
  const deletedAccountIdsRef = React.useRef(new Set<string>());
  const pendingDeletedAccountRef = React.useRef<string | null>(null);
  const activeUserIdRef = React.useRef<string | null>(null);
  const sessionEpochRef = React.useRef<{ userId: string | null }>({ userId: null });

  const applySession = React.useCallback((nextSession: Session | null) => {
    const userId = nextSession?.user?.id ?? null;
    if (sessionEpochRef.current.userId !== userId) sessionEpochRef.current = { userId };
    activeUserIdRef.current = userId;
    setSession(nextSession);
  }, []);

  const retryInitialization = React.useCallback(() => {
    setInitializationAttempt((attempt) => attempt + 1);
  }, []);

  React.useEffect(() => {
    if (isQaDemoMode) {
      const demoSession = createQaDemoSession();
      applySession(demoSession);
      setLoading(false);
      return;
    }

    let mounted = true;
    let settled = false;
    setLoading(true);
    setInitializationError(null);
    const failInitialization = (error: unknown) => {
      if (!mounted || settled) return;
      settled = true;
      clearTimeout(timeout);
      console.warn(
        '[auth initialize] Kunde inte läsa session:',
        error instanceof Error ? error.message : 'Okänt fel',
      );
      setInitializationError(
        'Vi kunde inte kontrollera din inloggning. Kontrollera internetanslutningen och försök igen.',
      );
      setLoading(false);
    };
    const timeout = setTimeout(() => {
      failInitialization(new Error('Sessionskontrollen tog för lång tid.'));
    }, 10_000);

    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!mounted || settled) return;
        settled = true;
        clearTimeout(timeout);
        const nextSession = data?.session ?? null;
        const retired = nextSession?.user?.id && deletedAccountIdsRef.current.has(nextSession.user.id);
        if (!retired && !pendingDeletedAccountRef.current) {
          applySession(nextSession);
        }
        setInitializationError(null);
        setLoading(false);
      } catch (error) {
        failInitialization(error);
      }
    })();

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (nextSession?.user?.id && deletedAccountIdsRef.current.has(nextSession.user.id)) return;
      // A failed local cleanup remains visible until its persistent removal is
      // verified; an SDK refresh must not route away from that recovery state.
      if (pendingDeletedAccountRef.current && !nextSession) return;
      // INITIAL_SESSION can contain null when the SDK failed to read storage.
      // getSession must confirm unauthenticated startup; valid sessions and real
      // auth events can recover immediately.
      if (!mounted || (event === 'INITIAL_SESSION' && !nextSession)) return;
      if (nextSession?.user?.id && pendingDeletedAccountRef.current !== nextSession.user.id) {
        pendingDeletedAccountRef.current = null;
        setPendingAccountDeletionId(null);
      }
      settled = true;
      clearTimeout(timeout);
      applySession(nextSession);
      setInitializationError(null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      sessionEpochRef.current = { userId: activeUserIdRef.current };
      clearTimeout(timeout);
      data.subscription.unsubscribe();
    };
  }, [initializationAttempt, applySession]);

  const signOut = React.useCallback(async () => {
    if (isQaDemoMode) {
      setSession(null);
      return true;
    }

    const userId = session?.user?.id;
    const epoch = sessionEpochRef.current;
    const isCurrent = () => sessionEpochRef.current === epoch && activeUserIdRef.current === (userId ?? null);
    if (!isCurrent()) return false;
    assertPrimarySessionMutationSupported();
    return withPrimarySessionMutation(async () => {
      if (!isCurrent()) return false;
      if (userId) {
        try {
          await deregisterPushToken(userId, isCurrent);
        } catch {
          // Push token cleanup is best-effort
        }
      }
      if (!isCurrent()) return false;
      try {
        const { data: currentSession, error: sessionError } = await supabase.auth.getSession();
        if (!isCurrent()) return false;
        if (sessionError) {
          console.warn('[auth logout] Kunde inte verifiera sessionen', 'session_unverified');
          throw sessionError;
        }
        if (currentSession.session?.user?.id !== userId) return false;
        const { error } = await supabase.auth.signOut();
        if (error) {
          console.warn('[auth logout] Kunde inte bekräfta utloggningen', 'logout_unconfirmed');
          throw error;
        }
        return true;
      } catch (error) {
        if (userId) {
          const canRestore = () => isCurrent() && !deletedAccountIdsRef.current.has(userId)
            && pendingDeletedAccountRef.current !== userId;
          if (canRestore()) await retryPushRegistration(userId, canRestore);
        }
        throw error;
      }
    });
  }, [session?.user?.id]);

  const finishAccountDeletion = React.useCallback(async (userId: string) => {
    deletedAccountIdsRef.current.add(userId);
    markDeletedAccountSession(userId);
    if (activeUserIdRef.current && activeUserIdRef.current !== userId) return false;
    pendingDeletedAccountRef.current = userId;
    setPendingAccountDeletionId(userId);
    const cleared = isQaDemoMode || await clearDeletedAccountSession(userId);
    if (pendingDeletedAccountRef.current === userId) {
      pendingDeletedAccountRef.current = null;
      setPendingAccountDeletionId(null);
    }
    if (!cleared || (activeUserIdRef.current && activeUserIdRef.current !== userId)) return false;
    activeUserIdRef.current = null;
    sessionEpochRef.current = { userId: null };
    setSession(previous => previous?.user?.id === userId ? null : previous);
    return true;
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      initializationError,
      retryInitialization,
      signOut,
      finishAccountDeletion,
      pendingAccountDeletionId,
    }),
    [session, loading, initializationError, retryInitialization, signOut, finishAccountDeletion, pendingAccountDeletionId],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}

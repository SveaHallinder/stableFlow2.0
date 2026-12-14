import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { createClient, navigatorLock, processLock, type Session, type SupportedStorage } from '@supabase/supabase-js';
import { createTimeoutFetch } from './requestTimeout';

const extra = Constants.expoConfig?.extra ?? {};

// Node hosts may inject window.__STABLEFLOW_WEB_ENV__ from SUPABASE_* at serve time
// (EXPO_PUBLIC_* cannot be bound via Cursor app secrets). Prefer that over the
// Metro-inlined process.env so one export can pick up host-provided client config.
function readWebRuntimeEnv(name: 'EXPO_PUBLIC_SUPABASE_URL' | 'EXPO_PUBLIC_SUPABASE_ANON_KEY'): string {
  try {
    const runtime = (globalThis as { __STABLEFLOW_WEB_ENV__?: Record<string, unknown> }).__STABLEFLOW_WEB_ENV__;
    const value = runtime?.[name];
    return typeof value === 'string' ? value.trim() : '';
  } catch {
    return '';
  }
}

const supabaseUrl =
  (readWebRuntimeEnv('EXPO_PUBLIC_SUPABASE_URL')
    || process.env.EXPO_PUBLIC_SUPABASE_URL
    || extra.supabaseUrl
    || extra.EXPO_PUBLIC_SUPABASE_URL
    || '')?.trim() ?? '';
const supabaseAnonKey =
  (readWebRuntimeEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY')
    || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
    || extra.supabaseAnonKey
    || extra.EXPO_PUBLIC_SUPABASE_ANON_KEY
    || '')?.trim() ?? '';

if (!supabaseUrl || !supabaseAnonKey) {
  if (__DEV__) {
    console.error(
      'KRITISK: Supabase-konfiguration saknas. Kontrollera EXPO_PUBLIC_SUPABASE_URL och EXPO_PUBLIC_SUPABASE_ANON_KEY i .env.',
    );
  }
}

export const supabaseConfig = {
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
  isConfigured: Boolean(supabaseUrl && supabaseAnonKey),
};

const secureStore = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

function projectRefFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.split('.')[0];
    return host || 'unknown';
  } catch {
    return 'unknown';
  }
}

// Keep the SDK's existing per-project key and browser memory fallback.
export const authStorageKey = `sb-${projectRefFromUrl(supabaseUrl)}-auth-token`;
function browserStorage(): SupportedStorage {
  try {
    if (typeof window !== 'undefined' && typeof document !== 'undefined' && globalThis.localStorage) {
      const probe = `lswt-${Math.random()}${Math.random()}`;
      globalThis.localStorage.setItem(probe, probe);
      globalThis.localStorage.removeItem(probe);
      return globalThis.localStorage;
    }
  } catch { /* Same in-memory fallback as the Auth SDK. */ }
  const memory = new Map<string, string>();
  return {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => { memory.set(key, value); },
    removeItem: key => { memory.delete(key); },
  };
}
const backingAuthStorage = Platform.OS === 'web' ? browserStorage() : secureStore;
const deletedAccountIds = new Set<string>();
const pendingStorageOperations = new Set<Promise<unknown>>();
let storageCleanupTimedOut = false;
const selectedSessionLock = Platform.OS === 'web' && globalThis.navigator?.locks ? navigatorLock : processLock;
const storageLockName = `account-storage:${authStorageKey}`;
async function withSessionLock<T>(name: string, operation: () => Promise<T>, acquireTimeout = -1): Promise<T> {
  const result = await selectedSessionLock(name, acquireTimeout, async () => {
    try { return { ok: true as const, value: await operation() }; }
    catch (error) { return { ok: false as const, error }; }
  });
  if (!result.ok) throw result.error;
  return result.value;
}
// All primary login/confirmation/logout writes share this application lock.
// Its name is separate from the SDK's auth lock to avoid recursive acquisition.
export const PRIMARY_SESSION_MUTATION_UNSUPPORTED_MESSAGE =
  'Din webbläsare kan inte hantera kontobyten säkert. Uppdatera webbläsaren eller använd StableFlow-appen.';
export class PrimarySessionMutationUnsupportedError extends Error {
  constructor() {
    super(PRIMARY_SESSION_MUTATION_UNSUPPORTED_MESSAGE);
    this.name = 'PrimarySessionMutationUnsupportedError';
  }
}
export function assertPrimarySessionMutationSupported(): void {
  if (Platform.OS === 'web' && !globalThis.navigator?.locks) {
    throw new PrimarySessionMutationUnsupportedError();
  }
}
export function withPrimarySessionMutation<T>(operation: () => Promise<T>): Promise<T> {
  assertPrimarySessionMutationSupported();
  return withSessionLock(`auth-mutation:${authStorageKey}`, operation);
}
function storageOperation<T>(operation: () => T | Promise<T>): Promise<T> {
  const pending = Promise.resolve().then(operation);
  pendingStorageOperations.add(pending);
  void pending.then(() => pendingStorageOperations.delete(pending), () => pendingStorageOperations.delete(pending));
  return pending;
}
function assertStorageAvailable(): void {
  if (storageCleanupTimedOut && pendingStorageOperations.size) {
    throw new Error('Account session storage is still busy. Retry after it responds or restart the app.');
  }
  storageCleanupTimedOut = false;
}
function storedUserId(key: string, value: string | null): string | null {
  if (!value || (key !== authStorageKey && key !== `${authStorageKey}-user`)) return null;
  try {
    const parsed = JSON.parse(value);
    return typeof parsed?.user?.id === 'string' ? parsed.user.id : null;
  } catch { return null; }
}
export const authStorage: SupportedStorage = {
  getItem: async key => {
    assertStorageAvailable();
    const value = await storageOperation(() => backingAuthStorage.getItem(key));
    const id = storedUserId(key, value);
    return id && deletedAccountIds.has(id) ? null : value;
  },
  setItem: async (key, value) => {
    const id = storedUserId(key, value);
    if (id && deletedAccountIds.has(id)) return;
    assertStorageAvailable();
    await withSessionLock(storageLockName, async () => {
      assertStorageAvailable();
      if (id && deletedAccountIds.has(id)) return;
      await storageOperation(() => backingAuthStorage.setItem(key, value));
    });
  },
  removeItem: async key => {
    assertStorageAvailable();
    await withSessionLock(storageLockName, async () => {
      assertStorageAvailable();
      await storageOperation(() => backingAuthStorage.removeItem(key));
    });
  },
};

// Only call after the server has explicitly confirmed this account's deletion.
// The adapter rejects late refresh writes for this UID, while another account
// may still sign in normally once this cleanup has settled.
export function markDeletedAccountSession(userId: string): void {
  if (!userId) throw new Error('The deleted account could not be identified.');
  deletedAccountIds.add(userId);
}
export async function clearDeletedAccountSession(userId: string): Promise<boolean> {
  markDeletedAccountSession(userId);
  let expired = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const checkAttempt = () => {
    if (expired) throw new Error('Account session cleanup timed out.');
    assertStorageAvailable();
  };
  checkAttempt();
  const deadline = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      expired = true;
      storageCleanupTimedOut = true;
      reject(new Error('Account session cleanup timed out.'));
    }, 10_000);
  });
  // SDK operations acquire auth before storage. Password login writes also use
  // the storage lock because the SDK does not take its auth lock for that path.
  const work = withSessionLock(`lock:${authStorageKey}`, async () => {
    checkAttempt();
    const storageWork = withSessionLock(storageLockName, async () => {
      checkAttempt();
      const value = await storageOperation(() => backingAuthStorage.getItem(authStorageKey));
      checkAttempt();
      const id = storedUserId(authStorageKey, value);
      if (id && id !== userId) return false;
      if (value && !id) throw new Error('The stored account could not be verified.');
      const cachedUser = await storageOperation(() => backingAuthStorage.getItem(`${authStorageKey}-user`));
      checkAttempt();
      const cachedId = storedUserId(`${authStorageKey}-user`, cachedUser);
      if (cachedId && cachedId !== userId) return false;
      if (cachedUser && !cachedId) throw new Error('The cached account could not be verified.');
      const keys = [authStorageKey, `${authStorageKey}-user`, `${authStorageKey}-code-verifier`];
      for (const key of keys) {
        checkAttempt();
        await storageOperation(() => backingAuthStorage.removeItem(key));
      }
      for (const key of keys) {
        checkAttempt();
        const remaining = await storageOperation(() => backingAuthStorage.getItem(key));
        checkAttempt();
        if (remaining !== null) {
          throw new Error('The local session cleanup could not be verified.');
        }
      }
      return true;
    });
    // Release auth on timeout; keep a physical storage operation serialized
    // until it responds, and stop its remaining removals via checkAttempt.
    return Promise.race([storageWork, deadline]);
  });
  try { return await Promise.race([work, deadline]); }
  finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: createTimeoutFetch((input, init) => fetch(input, init)) },
  auth: {
    storage: authStorage,
    storageKey: authStorageKey,
    lock: (name, acquireTimeout, operation) => withSessionLock(name, operation, acquireTimeout),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web',
  },
});

// The web SDK consumes recovery tokens before the reset screen can mount.
// Keep only an in-memory proof from its verified event, bound to this session.
let passwordRecoverySession: { userId: string; accessToken: string } | null = null;
const passwordRecoverySubscribers = new Set<() => void>();
let passwordRecoveryAttempt = 0;
// Code recovery never replaces the primary login or persists tokens to storage.
let recoveryCodeSession: Session | null = null;
let recoveryCodeEmail = '';
let recoveryCodeVersion = 0;
export function hasRecoveryCodeSession(session: Session | null): boolean {
  return Boolean(session && recoveryCodeSession && !deletedAccountIds.has(session.user.id)
    && recoveryCodeSession.user.id === session.user.id
    && recoveryCodeSession.access_token === session.access_token
    && typeof recoveryCodeSession.expires_at === 'number'
    && recoveryCodeSession.expires_at > Date.now() / 1000);
}
export function getRecoveryCodeState(): { email: string; session: Session | null; version: number } {
  const session = hasRecoveryCodeSession(recoveryCodeSession) ? recoveryCodeSession : null;
  return { email: recoveryCodeEmail, session: session ? { ...session, user: { ...session.user } } : null, version: recoveryCodeVersion };
}
export function clearRecoveryCodeSession(expectedVersion?: number): void {
  if (expectedVersion !== undefined && expectedVersion !== recoveryCodeVersion) return;
  recoveryCodeVersion += 1;
  recoveryCodeSession = null;
  recoveryCodeEmail = '';
  passwordRecoverySubscribers.forEach(listener => listener());
}
function consumeRecoveryCodeSession(session: Session, expectedVersion: number): void {
  if (expectedVersion !== recoveryCodeVersion || !hasRecoveryCodeSession(session)) return;
  recoveryCodeSession = null;
  recoveryCodeEmail = '';
  passwordRecoverySubscribers.forEach(listener => listener());
}
export function hasPasswordRecoverySession(session: Session | null): boolean {
  return Boolean(session && !deletedAccountIds.has(session.user.id)
    && passwordRecoverySession?.userId === session.user.id
    && passwordRecoverySession.accessToken === session.access_token);
}
export function subscribePasswordRecovery(listener: () => void): () => void {
  passwordRecoverySubscribers.add(listener);
  return () => { passwordRecoverySubscribers.delete(listener); };
}
function consumePasswordRecoverySession(session: Session): void {
  if (passwordRecoverySession?.userId !== session.user.id || passwordRecoverySession.accessToken !== session.access_token) return;
  passwordRecoverySession = null;
  passwordRecoverySubscribers.forEach(listener => listener());
}
function createRecoveryClient() {
  const values = new Map<string, string>();
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: { fetch: createTimeoutFetch((input, init) => fetch(input, init)) },
    auth: {
      storage: {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => { values.set(key, value); },
        removeItem: key => { values.delete(key); },
      },
      storageKey: `${authStorageKey}-recovery-${++passwordRecoveryAttempt}`,
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
export async function requestRecoveryCode(email: string, redirectTo: string, isCurrent: () => boolean = () => true): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || !isCurrent()) throw new Error('The recovery request is no longer valid.');
  const version = ++recoveryCodeVersion;
  recoveryCodeSession = null;
  recoveryCodeEmail = normalizedEmail;
  passwordRecoverySubscribers.forEach(listener => listener());
  const client = createRecoveryClient();
  try {
    const { error } = await client.auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
    if (error) throw error;
    if (version !== recoveryCodeVersion || !isCurrent()) throw new Error('The recovery request is no longer current.');
  } finally {
    await client.auth.stopAutoRefresh();
  }
}
export async function verifyRecoveryCode(email: string, token: string, isCurrent: () => boolean = () => true): Promise<Session> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || !/^\d{6}$/.test(token) || !isCurrent()) {
    throw new Error('Enter a valid recovery address and six-digit code.');
  }
  const version = ++recoveryCodeVersion;
  recoveryCodeSession = null;
  recoveryCodeEmail = normalizedEmail;
  passwordRecoverySubscribers.forEach(listener => listener());
  const client = createRecoveryClient();
  try {
    const { data, error } = await client.auth.verifyOtp({ email: normalizedEmail, token, type: 'recovery' });
    if (error) throw error;
    const session = data.session;
    if (version !== recoveryCodeVersion || !isCurrent() || !session?.access_token || !session.refresh_token
      || !session.user?.id || data.user?.id !== session.user.id || deletedAccountIds.has(session.user.id)
      || session.user.email?.trim().toLowerCase() !== normalizedEmail
      || typeof session.expires_at !== 'number' || session.expires_at <= Date.now() / 1000) {
      throw new Error('The recovery code could not be verified for this account.');
    }
    recoveryCodeSession = { ...session, user: { ...session.user } };
    passwordRecoverySubscribers.forEach(listener => listener());
    return { ...session, user: { ...session.user } };
  } finally {
    await client.auth.stopAutoRefresh();
  }
}
export async function verifyRecoverySession(tokens: { access_token: string; refresh_token: string }): Promise<Session> {
  const client = createRecoveryClient();
  try {
    const { data, error } = await client.auth.setSession(tokens);
    if (error) throw error;
    if (!data.session || deletedAccountIds.has(data.session.user.id)) throw new Error('The recovery session could not be verified.');
    return data.session;
  } finally {
    await client.auth.stopAutoRefresh();
  }
}
export async function updateRecoveryPassword(session: Session, password: string, origin?: 'code'): Promise<void> {
  if (deletedAccountIds.has(session.user.id)) throw new Error('The recovery account is no longer available.');
  const codeVersion = recoveryCodeVersion;
  if (origin === 'code' && !hasRecoveryCodeSession(session)) throw new Error('The recovery code is no longer valid.');
  const client = createRecoveryClient();
  try {
    const { data, error } = await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
    if (error) throw error;
    if (data.session?.user.id !== session.user.id || deletedAccountIds.has(session.user.id)) {
      throw new Error('The recovery session could not be verified for this account.');
    }
    if (origin === 'code' && (codeVersion !== recoveryCodeVersion || !hasRecoveryCodeSession(session))) {
      throw new Error('The recovery code is no longer current.');
    }
    const { data: updated, error: updateError } = await client.auth.updateUser({ password });
    if (updateError) throw updateError;
    if (updated.user?.id !== session.user.id || deletedAccountIds.has(session.user.id)) throw new Error('The password update could not be confirmed for this account.');
    if (origin === 'code') consumeRecoveryCodeSession(session, codeVersion);
    else consumePasswordRecoverySession(session);
  } finally {
    await client.auth.stopAutoRefresh();
  }
}
// Bind account settings to the displayed account without letting a later login
// redirect the write or letting its acknowledgement replace the primary session.
export async function updateAccountSecurity(
  expectedUserId: string,
  attributes: { password?: string; email?: string },
  options: { emailRedirectTo?: string } = {},
): Promise<void> {
  if (!expectedUserId || deletedAccountIds.has(expectedUserId)) throw new Error('The account is no longer available.');
  const { data: current, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const session = current.session;
  if (session?.user.id !== expectedUserId || deletedAccountIds.has(expectedUserId)) {
    throw new Error('The active account has changed.');
  }
  const client = createRecoveryClient();
  try {
    const { data: verified, error } = await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
    if (error) throw error;
    if (verified.session?.user.id !== expectedUserId || deletedAccountIds.has(expectedUserId)) {
      throw new Error('The session could not be verified for this account.');
    }
    const { data: updated, error: updateError } = await client.auth.updateUser(attributes, options);
    if (updateError) throw updateError;
    if (updated.user?.id !== expectedUserId || deletedAccountIds.has(expectedUserId)) {
      throw new Error('The account update could not be confirmed.');
    }
  } finally {
    await client.auth.stopAutoRefresh();
  }
}
supabase.auth.onAuthStateChange((event, session) => {
  if (session && deletedAccountIds.has(session.user.id)) return;
  const previous = passwordRecoverySession;
  if (event === 'PASSWORD_RECOVERY' && session) {
    passwordRecoverySession = { userId: session.user.id, accessToken: session.access_token };
  } else if (event === 'TOKEN_REFRESHED' && session && passwordRecoverySession?.userId === session.user.id) {
    passwordRecoverySession = { userId: session.user.id, accessToken: session.access_token };
  } else if ((event === 'SIGNED_IN' && (session?.user.id !== passwordRecoverySession?.userId || session?.access_token !== passwordRecoverySession?.accessToken))
    || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
    passwordRecoverySession = null;
  }
  if (previous?.userId !== passwordRecoverySession?.userId || previous?.accessToken !== passwordRecoverySession?.accessToken) {
    passwordRecoverySubscribers.forEach(listener => listener());
  }
});

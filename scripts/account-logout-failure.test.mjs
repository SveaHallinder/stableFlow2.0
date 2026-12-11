import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
import { createClient, processLock } from '@supabase/supabase-js';
import ts from 'typescript';

async function loadCallback(file, ownerName, name, dependencies) {
  const source = await readFile(new URL(file, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const owner = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === ownerName);
  const declaration = owner.body.statements.filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations])
    .find(node => node.name.getText(ast) === name);
  const { outputText } = ts.transpileModule(`export default ({ ${Object.keys(dependencies).join(', ')} }) => (${declaration.initializer.arguments[0].getText(ast)});`, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
}

const actor = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const flush = async () => { for (let tick = 0; tick < 10; tick++) await Promise.resolve(); };
let fixtureNumber = 0;
async function loadPrimaryMutation(key) {
  const source = await readFile(new URL('../lib/supabase.ts', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('supabase.ts', source, ts.ScriptTarget.Latest, true);
  const names = ['withSessionLock', 'withPrimarySessionMutation', 'assertPrimarySessionMutationSupported'];
  const body = ast.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text))
    .map(node => node.getText(ast)).join('\n').replace(/\bexport /g, '');
  const { outputText } = ts.transpileModule(`export default ({ Platform, selectedSessionLock, authStorageKey }) => {
    ${body}; return withPrimarySessionMutation;
  };`, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`))
    .default({ Platform: { OS: 'ios' }, selectedSessionLock: processLock, authStorageKey: key });
}
async function loadPushStatus(dependencies) {
  const source = await readFile(new URL('../hooks/usePushNotifications.ts', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('usePushNotifications.ts', source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(node => !ts.isImportDeclaration(node))
    .map(node => node.getText(ast)).join('\n').replace(/\bexport /g, '');
  const { outputText } = ts.transpileModule(`export default ({ ${Object.keys(dependencies).join(', ')} }) => {
    ${body}; return { hasPushRegistrationFailure, subscribePushRegistrationFailure,
      retryPushRegistration: typeof retryPushRegistration === 'function' ? retryPushRegistration : async () => {} };
  };`, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
}
async function setup() {
  const values = new Map();
  const controls = { failLogout: true, failRegistration: false, logoutResponse: null, registrationResponse: null, onRegistration() {} };
  const key = `offline-logout-${++fixtureNumber}`;
  const sdkUser = { id: actor, aud: 'authenticated', role: 'authenticated', email: 'offline@example.test',
    app_metadata: {}, user_metadata: {}, created_at: '2026-10-07T00:00:00Z' };
  const accessToken = [{ alg: 'HS256', typ: 'JWT' }, { sub: actor, exp: 4102444800 }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.offline';
  const supabase = createClient(`https://${key}.example.test`, 'offline-anon', {
    global: { fetch: async input => {
      if (String(input).includes('/logout')) {
        await controls.logoutResponse;
        return new globalThis.Response(JSON.stringify(controls.failLogout
          ? { message: 'private-token-and-email@example.test' } : {}), {
          status: controls.failLogout ? 500 : 200, headers: { 'content-type': 'application/json' },
        });
      }
      assert.match(String(input), /\/auth\/v1\/user$/);
      return new globalThis.Response(JSON.stringify(sdkUser), { headers: { 'content-type': 'application/json' } });
    } },
    auth: { storageKey: key, storage: {
      getItem: name => values.get(name) ?? null, setItem: (name, value) => values.set(name, value), removeItem: name => values.delete(name),
    }, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
  });
  assert.equal((await supabase.auth.setSession({ access_token: accessToken, refresh_token: 'private-refresh-token' })).error, null);
  const { data: { session } } = await supabase.auth.getSession();
  const state = { session, logs: [], releases: [], registrations: [] };
  const pushStatus = await loadPushStatus({ Platform: { OS: 'ios' }, supabase,
    registerPushToken: async (id, isCurrent) => {
      assert.equal(isCurrent(), true);
      state.registrations.push(id);
      controls.onRegistration();
      await controls.registrationResponse;
      return !controls.failRegistration;
    }, console: { warn: (...args) => state.logs.push(args) } });
  const dependencies = {
    isQaDemoMode: false, session, sessionEpochRef: { current: { userId: actor } }, activeUserIdRef: { current: actor },
    deletedAccountIdsRef: { current: new Set() }, pendingDeletedAccountRef: { current: null },
    assertPrimarySessionMutationSupported() {}, deregisterPushToken: async id => { state.releases.push(id); },
    retryPushRegistration: pushStatus.retryPushRegistration,
    withPrimarySessionMutation: await loadPrimaryMutation(key),
    supabase, setSession: update => { state.session = typeof update === 'function' ? update(state.session) : update; },
    console: { warn: (...args) => state.logs.push(args) },
  };
  return { state, dependencies, supabase, values, key, controls, pushStatus };
}

const loadSignOut = dependencies => loadCallback('../context/AuthContext.tsx', 'AuthProvider', 'signOut', dependencies);
function screenFixture(signOut) {
  const state = { messages: [], routes: [], loggingOut: false };
  const dependencies = {
    signOut, user: { id: actor }, securityAccountRef: { current: { userId: actor } },
    loggingOutRef: { current: false },
    setLoggingOut: value => { state.loggingOut = value; },
    toast: { showToast: (...args) => state.messages.push(args) }, router: { replace: route => state.routes.push(route) },
    PrimarySessionMutationUnsupportedError: class extends Error {}, PRIMARY_SESSION_MUTATION_UNSUPPORTED_MESSAGE: 'unsupported browser',
  };
  return { state, dependencies };
}
const loadLogout = dependencies => loadCallback('../app/settings/account.tsx', 'AccountSettingsScreen', 'handleLogout', dependencies);

test('installed SDK logout failure preserves the displayed and persisted session and permits retry', async () => {
  const fixture = await setup();
  try {
    const signOut = await loadSignOut(fixture.dependencies);
    await assert.rejects(signOut());
    assert.equal(fixture.state.session?.user.id, actor, 'An unconfirmed logout must keep the account visible for retry.');
    assert.equal((await fixture.supabase.auth.getSession()).data.session?.user.id, actor);
    assert.equal(JSON.parse(fixture.values.get(fixture.key)).user.id, actor);
    assert.match(fixture.state.logs[0]?.[0] ?? '', /^\[auth logout\]/);
    assert.doesNotMatch(JSON.stringify(fixture.state.logs), /private-token|private-refresh|email@example/);
    fixture.controls.failLogout = false;
    assert.equal(await signOut(), true);
    assert.equal((await fixture.supabase.auth.getSession()).data.session, null);
    assert.equal(fixture.values.has(fixture.key), false);
  } finally { await fixture.supabase.auth.stopAutoRefresh(); }
});

test('a failed SDK session read cannot be reported as successful logout', async () => {
  const fixture = await setup();
  try {
    fixture.dependencies.supabase = { auth: { getSession: async () => ({ data: { session: null }, error: new Error('private-storage-value') }),
      signOut: () => assert.fail('Cannot log out without a verified current session.') } };
    await assert.rejects((await loadSignOut(fixture.dependencies))());
    assert.equal(fixture.state.session?.user.id, actor);
    assert.doesNotMatch(JSON.stringify(fixture.state.logs), /private-storage-value/);
  } finally { await fixture.supabase.auth.stopAutoRefresh(); }
});

test('push recovery restores the same account after release succeeds but installed SDK logout fails', async () => {
  const fixture = await setup();
  try {
    await assert.rejects((await loadSignOut(fixture.dependencies))());
    assert.deepEqual(fixture.state.releases, [actor]);
    assert.deepEqual(fixture.state.registrations, [actor]);
    assert.equal(fixture.pushStatus.hasPushRegistrationFailure(actor), false);
    assert.equal(fixture.state.session?.user.id, actor);
  } finally { await fixture.supabase.auth.stopAutoRefresh(); }
});

test('push recovery publishes the existing account-bound retry status when restoration fails', async () => {
  const fixture = await setup();
  const changes = [];
  const unsubscribe = fixture.pushStatus.subscribePushRegistrationFailure(() =>
    changes.push(fixture.pushStatus.hasPushRegistrationFailure(actor)));
  try {
    fixture.controls.failRegistration = true;
    await assert.rejects((await loadSignOut(fixture.dependencies))());
    assert.deepEqual(fixture.state.releases, [actor]);
    assert.deepEqual(fixture.state.registrations, [actor]);
    assert.equal(fixture.pushStatus.hasPushRegistrationFailure(actor), true);
    assert.equal(fixture.pushStatus.hasPushRegistrationFailure(other), false);
    assert.deepEqual(changes, [true]);
  } finally { unsubscribe(); await fixture.supabase.auth.stopAutoRefresh(); }
});

test('a successful logout does not restore push registration', async () => {
  const fixture = await setup();
  try {
    fixture.controls.failLogout = false;
    assert.equal(await (await loadSignOut(fixture.dependencies))(), true);
    assert.deepEqual(fixture.state.releases, [actor]);
    assert.deepEqual(fixture.state.registrations, []);
  } finally { await fixture.supabase.auth.stopAutoRefresh(); }
});

for (const identity of ['B', 'new A', 'deleted', 'pending deletion']) {
  test(`failed logout cannot restore push registration for ${identity}`, async () => {
    const fixture = await setup();
    const wait = deferred();
    const requested = deferred();
    try {
      fixture.controls.logoutResponse = wait.promise;
      const sdkSignOut = fixture.supabase.auth.signOut.bind(fixture.supabase.auth);
      fixture.supabase.auth.signOut = (...args) => { requested.resolve(); return sdkSignOut(...args); };
      const pending = (await loadSignOut(fixture.dependencies))();
      const rejected = assert.rejects(pending);
      await requested.promise;
      if (identity === 'deleted') fixture.dependencies.deletedAccountIdsRef.current.add(actor);
      else if (identity === 'pending deletion') fixture.dependencies.pendingDeletedAccountRef.current = actor;
      else {
        fixture.dependencies.sessionEpochRef.current = { userId: identity === 'B' ? other : actor };
        fixture.dependencies.activeUserIdRef.current = identity === 'B' ? other : actor;
      }
      wait.resolve();
      await rejected;
      assert.deepEqual(fixture.state.registrations, []);
      assert.equal(fixture.pushStatus.hasPushRegistrationFailure(actor), false);
    } finally { wait.resolve(); await fixture.supabase.auth.stopAutoRefresh(); }
  });
}

test('push recovery verifies the SDK account again before attempting registration', async () => {
  const fixture = await setup();
  try {
    const readSession = fixture.supabase.auth.getSession.bind(fixture.supabase.auth);
    let reads = 0;
    fixture.supabase.auth.getSession = () => ++reads === 1 ? readSession()
      : Promise.resolve({ data: { session: { user: { id: other } } }, error: null });
    await assert.rejects((await loadSignOut(fixture.dependencies))());
    assert.ok(reads >= 2, 'Restoration must recheck the SDK session after logout failure.');
    assert.deepEqual(fixture.state.registrations, []);
    assert.equal(fixture.pushStatus.hasPushRegistrationFailure(other), false);
  } finally { await fixture.supabase.auth.stopAutoRefresh(); }
});

test('push recovery bounds a hung session read and a late read cannot register the device', async () => {
  const verification = deferred();
  const timers = [];
  const registrations = [];
  const pushStatus = await loadPushStatus({ Platform: { OS: 'ios' },
    supabase: { auth: { getSession: () => verification.promise } },
    registerPushToken: async id => { registrations.push(id); return true; },
    setTimeout: (callback, delay) => { timers.push({ callback, delay }); return 1; }, clearTimeout() {}, console: { warn() {} } });
  const pending = pushStatus.retryPushRegistration(actor, () => true);
  assert.equal(timers[0]?.delay, 5_000);
  timers[0].callback();
  await pending;
  assert.equal(pushStatus.hasPushRegistrationFailure(actor), true);
  verification.resolve({ data: { session: { user: { id: actor } } }, error: null });
  await flush();
  assert.deepEqual(registrations, []);
});

test('a second logout waits for push restoration before releasing the device again', async () => {
  const fixture = await setup();
  const restoring = deferred();
  const release = deferred();
  try {
    fixture.controls.onRegistration = () => restoring.resolve();
    fixture.controls.registrationResponse = release.promise;
    const signOut = await loadSignOut(fixture.dependencies);
    const first = assert.rejects(signOut());
    await restoring.promise;
    const second = signOut();
    await flush();
    assert.deepEqual(fixture.state.releases, [actor]);
    fixture.controls.failLogout = false;
    release.resolve();
    await first;
    assert.equal(await second, true);
    assert.deepEqual(fixture.state.releases, [actor, actor]);
    assert.deepEqual(fixture.state.registrations, [actor]);
  } finally { release.resolve(); await fixture.supabase.auth.stopAutoRefresh(); }
});

for (const nextId of [other, actor]) {
  test(`an old logout cannot sign out ${nextId === actor ? 'a new A session after A to B to A' : 'B'} while push cleanup waits`, async () => {
    const fixture = await setup();
    const wait = deferred();
    try {
      fixture.dependencies.deregisterPushToken = () => wait.promise;
      fixture.dependencies.supabase = { auth: { signOut: () => assert.fail('A stale attempt cannot log out a new session.') } };
      const pending = (await loadSignOut(fixture.dependencies))();
      fixture.dependencies.sessionEpochRef.current = { userId: other };
      fixture.dependencies.activeUserIdRef.current = other;
      if (nextId === actor) {
        fixture.dependencies.sessionEpochRef.current = { userId: actor };
        fixture.dependencies.activeUserIdRef.current = actor;
      }
      wait.resolve();
      assert.equal(await pending, false);
      assert.equal(fixture.state.session?.user.id, actor);
    } finally { wait.resolve(); await fixture.supabase.auth.stopAutoRefresh(); }
  });
}

test('a failed logout keeps the account screen in place and displays an error', async () => {
  const fixture = screenFixture(async () => { throw new Error('offline'); });
  await (await loadLogout(fixture.dependencies))();
  await flush();
  assert.deepEqual(fixture.state.routes, []);
  assert.deepEqual(fixture.state.messages, [['Kunde inte logga ut.', 'error']]);
  assert.equal(fixture.state.loggingOut, false);
});

test('a confirmed logout for the displayed account returns to login with success', async () => {
  const fixture = screenFixture(async () => true);
  await (await loadLogout(fixture.dependencies))();
  await flush();
  assert.deepEqual(fixture.state.routes, ['/(auth)']);
  assert.deepEqual(fixture.state.messages, [['Du är utloggad.', 'success']]);
  assert.equal(fixture.state.loggingOut, false);
});

test('a successful logout still toasts and navigates after the session account ref clears', async () => {
  const wait = deferred();
  const fixture = screenFixture(async () => { await wait.promise; return true; });
  const pending = (await loadLogout(fixture.dependencies))();
  assert.equal(fixture.state.loggingOut, true);
  // Mimic AuthContext clearing user id after signOut before the screen callback settles.
  fixture.dependencies.securityAccountRef.current = { userId: undefined };
  wait.resolve();
  await pending;
  await flush();
  assert.deepEqual(fixture.state.routes, ['/(auth)']);
  assert.deepEqual(fixture.state.messages, [['Du är utloggad.', 'success']]);
  assert.equal(fixture.state.loggingOut, false);
});

test('a canceled logout cannot show success or navigate to login', async () => {
  const fixture = screenFixture(async () => false);
  await (await loadLogout(fixture.dependencies))();
  await flush();
  assert.deepEqual(fixture.state.messages, []);
  assert.deepEqual(fixture.state.routes, []);
  assert.equal(fixture.state.loggingOut, false);
});

for (const failure of [false, true]) {
  test(`a late logout ${failure ? 'error' : 'success'} cannot navigate or toast over a newer account`, async () => {
    const wait = deferred();
    const fixture = screenFixture(async () => { await wait.promise; if (failure) throw new Error('offline'); return true; });
    const pending = (await loadLogout(fixture.dependencies))();
    fixture.dependencies.securityAccountRef.current = { userId: other };
    wait.resolve();
    await pending;
    await flush();
    assert.deepEqual(fixture.state.messages, []);
    assert.deepEqual(fixture.state.routes, []);
  });
}

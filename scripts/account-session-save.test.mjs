import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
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

const profile = { id: 'A', name: 'Anna', phone: '070', location: 'Gamla platsen', membership: [] };
const deferred = () => { let resolve; let reject; const promise = new Promise((done, fail) => { resolve = done; reject = fail; }); return { promise, resolve, reject }; };
function setup() {
  const answer = deferred();
  const state = { writes: [], draft: { ...profile, name: 'Anna II' }, errors: [], messages: [], logs: [], saving: [] };
  const dependencies = {
    currentUser: profile, draft: state.draft, user: { id: 'A' }, securityAccountRef: { current: { userId: 'A' } },
    draftUserIdRef: { current: 'A' }, savingProfileRef: { current: false }, dirtyProfileRef: { current: new Set(['name']) },
    actions: { updateProfile: input => { state.writes.push(input); return answer.promise; } },
    setSavingProfile: value => state.saving.push(value), setProfileError: value => state.errors.push(value),
    setDraft: value => { state.draft = typeof value === 'function' ? value(state.draft) : value; },
    toast: { showToast: (...args) => state.messages.push(args) }, console: { warn: (...args) => state.logs.push(args) },
  };
  return { answer, state, dependencies };
}
const loadSave = dependencies => loadCallback('../app/settings/account.tsx', 'AccountSettingsScreen', 'handleSave', dependencies);

test('a current profile acknowledgement updates its draft and releases the save button', async () => {
  const fixture = setup();
  const pending = (await loadSave(fixture.dependencies))();
  assert.deepEqual(fixture.state.writes, [{ name: 'Anna II' }]);
  assert.deepEqual(fixture.state.messages, []);
  fixture.answer.resolve({ success: true, data: { ...profile, name: 'Anna II' } });
  await pending;
  assert.deepEqual(fixture.state.draft, { name: 'Anna II', phone: '070', location: 'Gamla platsen' });
  assert.deepEqual(fixture.state.messages, [['Uppgifter sparade.', 'success']]);
  assert.deepEqual(fixture.state.saving, [true, false]);
  assert.equal(fixture.dependencies.dirtyProfileRef.current.size, 0);
  assert.equal(fixture.dependencies.savingProfileRef.current, false);
});

test('a profile receipt preserves fields refreshed while the save was pending', async () => {
  const answer = deferred();
  const stateRef = { current: { currentUserId: 'A', users: { A: profile } } };
  const dispatched = [];
  const update = await loadCallback('../context/AppDataContext.tsx', 'AppDataProvider', 'updateProfile', {
    stateRef, hasOwnProperty: (value, key) => Object.prototype.hasOwnProperty.call(value, key),
    pendingDataWrites: { current: new Set() }, dataWriteVersion: { current: 0 }, persistProfileUpdate: () => answer.promise,
    dispatch: action => dispatched.push(action),
  });
  const pending = update({ phone: '071' });
  stateRef.current = { currentUserId: 'A', users: { A: { ...profile, location: 'Nya platsen' } } };
  answer.resolve({ success: true, data: { id: 'A', full_name: 'Anna', phone: '071', location: 'Nya platsen' } });
  const result = await pending;
  assert.equal(result.data.location, 'Nya platsen');
  assert.equal(result.data.phone, '071');
  assert.deepEqual(dispatched, [{ type: 'USER_UPDATE', payload: { id: 'A', updates: { phone: '071' } } }]);
});

for (const identity of ['B', 'new A', 'unmounted']) {
  for (const outcome of ['success', 'failure', 'rejection']) {
    test(`a late profile ${outcome} cannot touch the ${identity} form`, async () => {
      const fixture = setup();
      const pending = (await loadSave(fixture.dependencies))();
      fixture.dependencies.securityAccountRef.current = { userId: identity === 'B' ? 'B' : identity === 'new A' ? 'A' : undefined };
      fixture.state.draft = { name: 'Nytt utkast', phone: '072', location: 'Ny plats' };
      fixture.dependencies.dirtyProfileRef.current = new Set(['name', 'phone']);
      fixture.dependencies.savingProfileRef.current = true;
      const snapshot = globalThis.structuredClone(fixture.state);
      if (outcome === 'rejection') fixture.answer.reject(new Error('private-profile-and-token'));
      else fixture.answer.resolve(outcome === 'success' ? { success: true, data: { ...profile, name: 'Anna II' } }
        : { success: false, reason: 'Sparningen misslyckades.' });
      await pending;
      assert.deepEqual(fixture.state, snapshot);
      assert.deepEqual([...fixture.dependencies.dirtyProfileRef.current], ['name', 'phone']);
      assert.equal(fixture.dependencies.savingProfileRef.current, true);
    });
  }
}

for (const stale of ['profile', 'draft']) {
  test(`an old ${stale} cannot be submitted in B's first render before the reset effect`, async () => {
    const fixture = setup();
    fixture.dependencies.user = { id: 'B' };
    fixture.dependencies.securityAccountRef.current = { userId: 'B' };
    if (stale === 'draft') fixture.dependencies.currentUser = { ...profile, id: 'B' };
    const pending = (await loadSave(fixture.dependencies))();
    fixture.answer.resolve({ success: false, reason: 'unused' });
    await pending;
    assert.deepEqual(fixture.state.writes, []);
    assert.deepEqual(fixture.state.saving, []);
  });
}

test('a current profile save failure retains its draft without logging profile values', async () => {
  const fixture = setup();
  const original = globalThis.structuredClone(fixture.state.draft);
  const pending = (await loadSave(fixture.dependencies))();
  fixture.answer.reject(new Error('private-profile-and-token'));
  await pending;
  assert.deepEqual(fixture.state.draft, original);
  assert.deepEqual([...fixture.dependencies.dirtyProfileRef.current], ['name']);
  assert.deepEqual(fixture.state.saving, [true, false]);
  assert.match(fixture.state.errors.at(-1), /Profilen kunde inte sparas/);
  assert.match(fixture.state.logs[0][0], /^\[profile form\]/);
  assert.doesNotMatch(JSON.stringify(fixture.state.logs.map(args => args.map(value =>
    value instanceof Error ? { name: value.name, message: value.message } : value))), /private-profile-and-token/);
});

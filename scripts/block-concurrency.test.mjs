import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
import ts from 'typescript';

const source = await readFile(new URL('../context/AppDataContext.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('AppDataContext.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const provider = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'AppDataProvider');

async function fixture(blockedUserIds = []) {
  let state = { currentUserId: 'account-A', sessionUserId: 'account-A', blockedUserIds };
  const stateRef = { current: state };
  const chatReadScope = { current: { userId: 'account-A', epoch: 0 } };
  const pendingDataWrites = { current: new Set() };
  const requests = [];
  const dispatched = [];
  const warnings = [];
  const request = (operation, targetUserId) => {
    let resolve;
    let reject;
    const promise = new Promise((finish, fail) => { resolve = finish; reject = fail; });
    requests.push({ operation, targetUserId, resolve, reject });
    return promise;
  };
  const dependencies = {
    stateRef, chatReadScope, pendingDataWrites, dataWriteVersion: { current: 0 },
    user: { id: 'account-A' }, isQaDemoMode: false, generateId: () => 'synthetic-block-id',
    dispatch(action) {
      dispatched.push(action);
      state = { ...state, ...action.payload };
    },
    reportPersistErrorRef: { current: (...args) => warnings.push(args) },
    supabase: { from: () => ({
      insert: payload => request('block', payload.blocked_user_id),
      delete() {
        let targetUserId;
        const query = {
          eq(field, value) { if (field === 'blocked_user_id') targetUserId = value; return query; },
          then(resolve, reject) { return request('unblock', targetUserId).then(resolve, reject); },
        };
        return query;
      },
    }) },
  };
  const callbacks = {};
  for (const name of ['blockUser', 'unblockUser']) {
    const declaration = provider.body.statements.filter(ts.isVariableStatement)
      .flatMap(node => [...node.declarationList.declarations]).find(node => node.name.getText(ast) === name);
    const { outputText } = ts.transpileModule(`export default ({ ${Object.keys(dependencies).join(', ')} }) => (${declaration.initializer.arguments[0].getText(ast)});`, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    callbacks[name] = (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
  }
  return {
    ...callbacks, dependencies, requests, dispatched, warnings,
    get blocked() { return state.blockedUserIds; },
    render() { stateRef.current = state; },
    switchAccount(userId, nextBlocked = []) {
      chatReadScope.current = { userId, epoch: chatReadScope.current.epoch + 1 };
      state = { currentUserId: userId, sessionUserId: userId, blockedUserIds: nextBlocked };
      stateRef.current = state;
    },
  };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('failed block preserves another target whose block was confirmed later', async () => {
  const f = await fixture();
  const first = f.blockUser('peer-A');
  f.render();
  const second = f.blockUser('peer-B');
  f.render();
  f.requests[1].resolve({ error: null });
  assert.equal((await second).success, true);
  f.requests[0].resolve({ error: { code: '42501' } });
  assert.equal((await first).success, false);
  assert.deepEqual(f.blocked, ['peer-B']);
  assert.equal(f.dependencies.pendingDataWrites.current.size, 0);
});

test('failed unblock preserves a confirmed unblock of another target', async () => {
  const f = await fixture(['peer-A', 'peer-B']);
  const first = f.unblockUser('peer-A');
  await flush();
  f.render();
  const second = f.unblockUser('peer-B');
  await flush();
  f.render();
  f.requests[1].resolve({ error: null });
  assert.equal((await second).success, true);
  f.requests[0].resolve({ error: { code: '42501' } });
  assert.equal((await first).success, false);
  assert.deepEqual(f.blocked, ['peer-A']);
});

test('two different blocks in the same event tick both remain visible', async () => {
  const f = await fixture();
  const first = f.blockUser('peer-A');
  const second = f.blockUser('peer-B');
  assert.deepEqual(f.blocked, ['peer-A', 'peer-B']);
  f.requests[0].resolve({ error: null });
  f.requests[1].resolve({ error: null });
  assert.equal((await first).success, true);
  assert.equal((await second).success, true);
});

for (const startBlocked of [false, true]) {
  test(`${startBlocked ? 'unblock' : 'block'} excludes same-target duplicates and opposite writes until completion`, async () => {
    const f = await fixture(startBlocked ? ['peer'] : []);
    const perform = startBlocked ? f.unblockUser : f.blockUser;
    const opposite = startBlocked ? f.blockUser : f.unblockUser;
    const pending = perform('peer');
    await flush();
    f.render();
    const duplicate = await perform('peer');
    assert.equal(duplicate.success, false);
    const inverse = await opposite('peer');
    assert.equal(inverse.success, false);
    assert.equal(f.requests.length, 1);
    f.requests[0].resolve({ error: null });
    assert.equal((await pending).success, true);
    assert.equal(f.dependencies.pendingDataWrites.current.size, 0);
  });
}

for (const startBlocked of [false, true]) {
  test(`late ${startBlocked ? 'unblock' : 'block'} failure cannot alter another account`, async () => {
    const f = await fixture(startBlocked ? ['peer'] : []);
    const pending = (startBlocked ? f.unblockUser : f.blockUser)('peer');
    await flush();
    f.switchAccount('account-B', ['B-only']);
    const dispatchCount = f.dispatched.length;
    f.requests[0].resolve({ error: { code: '42501' } });
    assert.equal((await pending).success, false);
    assert.deepEqual(f.blocked, ['B-only']);
    assert.equal(f.dispatched.length, dispatchCount);
    assert.equal(f.warnings.length, 0);
    assert.equal(f.dependencies.pendingDataWrites.current.size, 0);
  });
}

for (const error of [null, { code: '42501' }]) {
  test(`A-to-B-to-A account epoch ignores an old ${error ? 'failure' : 'success'} and retains the new target lock`, async () => {
    const f = await fixture();
    const stale = f.blockUser('peer');
    f.switchAccount('account-B');
    f.switchAccount('account-A', ['current-only']);
    const current = f.blockUser('peer');
    f.render();
    assert.equal(f.requests.length, 2);
    const dispatchCount = f.dispatched.length;
    f.requests[0].resolve({ error });
    assert.equal((await stale).success, false);
    assert.deepEqual(f.blocked, ['current-only', 'peer']);
    assert.equal(f.dispatched.length, dispatchCount);
    assert.equal((await f.unblockUser('peer')).success, false);
    assert.equal(f.requests.length, 2);
    f.requests[1].resolve({ error: null });
    assert.equal((await current).success, true);
    assert.equal(f.dependencies.pendingDataWrites.current.size, 0);
  });
}

for (const startBlocked of [false, true]) {
  test(`thrown ${startBlocked ? 'unblock' : 'block'} error restores only its target and releases the lock`, async () => {
    const f = await fixture(startBlocked ? ['peer'] : []);
    const pending = (startBlocked ? f.unblockUser : f.blockUser)('peer');
    await flush();
    f.render();
    f.requests[0].reject(new Error('Synthetic network failure'));
    assert.equal((await pending).success, false);
    assert.deepEqual(f.blocked, startBlocked ? ['peer'] : []);
    assert.equal(f.dependencies.pendingDataWrites.current.size, 0);
    assert.match(f.warnings[0][0], /^\[member block\]/);
  });
}

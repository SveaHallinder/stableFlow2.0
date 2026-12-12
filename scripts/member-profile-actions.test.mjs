import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../app/(tabs)/(today)/members/[id].tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('member.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const screen = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'MemberProfileScreen');
async function load(name, dependencies) {
  const declaration = screen.body.statements.filter(ts.isVariableStatement)
    .flatMap(node => [...node.declarationList.declarations]).find(node => node.name.getText(ast) === name);
  assert.ok(declaration, name);
  const { outputText } = ts.transpileModule(`export default ({${Object.keys(dependencies).join(',')}}) => (${declaration.initializer.arguments[0].getText(ast)});`, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
}
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
function fixture() {
  const state = { writes: [], routes: [], toasts: [], confirmations: [], busy: [], logs: [] };
  const dependencies = {
    member: { id: 'peer', name: 'Lisa' }, isSelf: false, stableId: 'stable', canManageMembers: true,
    memberScopeRef: { current: {} }, confirmingRemovalRef: { current: null }, startingChatRef: { current: false },
    memberSavingRef: { current: false },
    setStartingChat: value => state.busy.push(value),
    router: { push: route => state.routes.push(route) }, handleBack: () => state.routes.push('back'),
    toast: { showToast: (...args) => state.toasts.push(args) }, console: { warn: (...args) => state.logs.push(args) },
    confirmAction: async options => { state.confirmations.push(options); return true; },
    runMemberChange: async operation => (await operation()).success,
    actions: {
      createPrivateConversation: async id => { state.writes.push(['chat', id]); return { success: true, data: 'chat' }; },
      removeMemberFromStable: async (...args) => { state.writes.push(['remove', ...args]); return { success: true }; },
    },
  };
  return { state, dependencies };
}

test('canceling member removal produces no write or success; confirming sends exactly one scoped write', async () => {
  for (const confirmed of [false, true]) {
    const f = fixture();
    f.dependencies.confirmAction = async options => { f.state.confirmations.push(options); return confirmed; };
    await (await load('handleRemoveMember', f.dependencies))();
    assert.equal(f.state.confirmations.length, 1);
    assert.match(f.state.confirmations[0].message, /åtkomst/);
    assert.deepEqual(f.state.writes, confirmed ? [['remove', 'peer', 'stable']] : []);
    assert.deepEqual(f.state.routes, confirmed ? ['back'] : []);
    assert.equal(f.state.toasts.length, confirmed ? 1 : 0);
  }
});

test('duplicate member removal opens one confirmation and a changed profile cancels its pending approval', async () => {
  const f = fixture(), answer = deferred();
  f.dependencies.confirmAction = async options => { f.state.confirmations.push(options); return answer.promise; };
  const remove = await load('handleRemoveMember', f.dependencies);
  const first = remove();
  const second = remove();
  f.dependencies.memberScopeRef.current = {};
  answer.resolve(true);
  await Promise.all([first, second]);
  assert.equal(f.state.confirmations.length, 1);
  assert.deepEqual(f.state.writes, []);
  assert.deepEqual(f.state.routes, []);
  assert.deepEqual(f.state.toasts, []);
});

test('a late member removal cannot navigate back from the newer profile', async () => {
  const f = fixture(), receipt = deferred(), started = deferred();
  f.dependencies.actions.removeMemberFromStable = () => { started.resolve(); return receipt.promise; };
  const pending = (await load('handleRemoveMember', f.dependencies))();
  await started.promise;
  f.dependencies.memberScopeRef.current = {};
  receipt.resolve({ success: true });
  await pending;
  assert.deepEqual(f.state.routes, []);
  assert.deepEqual(f.state.toasts, []);
});

test('a second chat tap waits for the first receipt and successful creation opens the peer once', async () => {
  const f = fixture(), receipt = deferred();
  f.dependencies.actions.createPrivateConversation = id => { f.state.writes.push(['chat', id]); return receipt.promise; };
  const open = await load('handleMessage', f.dependencies);
  const first = open();
  const second = open();
  assert.equal(f.state.writes.length, 1);
  assert.deepEqual(f.state.routes, []);
  receipt.resolve({ success: true, data: 'chat' });
  await Promise.all([first, second]);
  assert.deepEqual(f.state.routes, [{ pathname: '/chat/[id]', params: { id: 'chat', name: 'Lisa' } }]);
  assert.deepEqual(f.state.busy, [true, false]);
});

test('a rejected chat start reports a safe error and allows another try', async () => {
  const f = fixture();
  f.dependencies.actions.createPrivateConversation = async () => { throw new Error('PRIVATE contact-and-token'); };
  const open = await load('handleMessage', f.dependencies);
  await open();
  assert.equal(f.dependencies.startingChatRef.current, false);
  assert.match(f.state.toasts[0][0], /Försök igen/);
  assert.doesNotMatch(JSON.stringify(f.state.logs), /PRIVATE|contact-and-token/);
  f.dependencies.actions.createPrivateConversation = async () => ({ success: true, data: 'retry-chat' });
  await open();
  assert.equal(f.state.routes[0].params.id, 'retry-chat');
});

for (const outcome of ['success', 'failure', 'rejection']) {
  test(`late chat ${outcome} cannot change a newer member/profile attempt`, async () => {
    const f = fixture(), receipt = deferred();
    f.dependencies.actions.createPrivateConversation = () => receipt.promise;
    const pending = (await load('handleMessage', f.dependencies))();
    f.dependencies.memberScopeRef.current = {};
    f.dependencies.startingChatRef.current = true;
    const before = structuredClone(f.state);
    if (outcome === 'rejection') receipt.reject(new Error('late'));
    else receipt.resolve(outcome === 'success' ? { success: true, data: 'old-chat' } : { success: false, reason: 'old-error' });
    await pending;
    assert.deepEqual(f.state, before);
    assert.equal(f.dependencies.startingChatRef.current, true);
  });
}

test('unmounted member handlers cannot start a chat or remove membership', async () => {
  const f = fixture();
  f.dependencies.memberScopeRef.current = null;
  await (await load('handleMessage', f.dependencies))();
  await (await load('handleRemoveMember', f.dependencies))();
  assert.deepEqual(f.state.writes, []);
  assert.deepEqual(f.state.confirmations, []);
});

test('a failed block operation retains visible retry feedback on the member profile', async () => {
  const f = fixture();
  f.dependencies.isBlocked = false;
  f.dependencies.actions.blockUser = async () => ({ success: false, reason: 'Blockeringen kunde inte sparas.' });
  await (await load('handleToggleBlock', f.dependencies))();
  assert.deepEqual(f.state.toasts, [['Blockeringen kunde inte sparas.', 'error']]);
});

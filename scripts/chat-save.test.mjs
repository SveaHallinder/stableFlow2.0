import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
import ts from 'typescript';

async function loadAction(dependencies) {
  const source = await readFile(new URL('../context/AppDataContext.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('AppDataContext.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const provider = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'AppDataProvider');
  const declaration = provider.body.statements.filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations]).find(node => node.name.getText(ast) === 'sendConversationMessage');
  const callback = declaration.initializer.arguments[0].getText(ast);
  const { outputText } = ts.transpileModule(`export default ({ ${Object.keys(dependencies).join(', ')} }) => (${callback});`, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
}

for (const succeeds of [false, true]) {
  test(`chat appends only a confirmed message (${succeeds ? 'success' : 'failure'})`, async () => {
    let finish;
    const operation = new Promise(resolve => { finish = resolve; });
    const dispatched = [];
    const pending = new Set();
    const saved = { id: 'request-id', conversationId: 'chat', authorId: 'user', text: 'Hej', timestamp: '2026-09-08T08:00:00Z', status: 'sent' };
    const action = await loadAction({
      user: { id: 'user' }, chatReadScope: { current: { userId: 'user', epoch: 0 } },
      stateRef: { current: { currentUserId: 'user', sessionUserId: 'user', currentStableId: 'stable', blockedUserIds: [], messages: [{ id: 'chat', title: 'Stallet' }], conversations: {} } },
      dispatch: action => dispatched.push(action), generateId: () => 'generated-id', formatTimeAgo: () => 'nu',
      pendingDataWrites: { current: pending }, dataWriteVersion: { current: 0 },
      trackDataWrite: () => {}, persistConversationMessage: message => { assert.equal(message.id, 'request-id'); return operation; },
    });
    const result = action('chat', ' Hej ', 'request-id');
    assert.equal(dispatched.length, 0);
    assert.equal(pending.size, 1);
    finish(succeeds ? { success: true, data: saved } : { success: false, reason: 'Network failure' });
    assert.equal((await result).success, succeeds);
    assert.equal(dispatched.length, succeeds ? 1 : 0);
    assert.equal(pending.size, 0);
    if (succeeds) assert.deepEqual(dispatched[0].payload.message, saved);
  });
}

async function guardedSend(changes = {}) {
  const persisted = [], dispatched = [];
  const stateRef = { current: {
    currentUserId: 'user', sessionUserId: 'user', currentStableId: 'stable', blockedUserIds: ['blocked'],
    messages: [{ id: 'chat', title: 'Medlem', group: false, chatKind: 'direct', participantUserIds: ['user', 'peer'] }],
    conversations: {}, ...changes,
  } };
  const chatReadScope = { current: { userId: 'user', epoch: 0 } };
  const pendingDataWrites = { current: new Set() };
  let respond = async message => ({ success: true, data: message });
  const dependencies = {
    user: { id: 'user' }, stateRef, chatReadScope, pendingDataWrites, dataWriteVersion: { current: 0 },
    dispatch: action => dispatched.push(action), generateId: () => 'message-id', formatTimeAgo: () => 'nu',
    verifyMemberGroupAccess: async () => true, recurringScopeRef: { current: {} }, hasCustomChatAccess: () => true,
    persistConversationMessage: async message => { persisted.push(message); return respond(message); },
  };
  return { send: await loadAction(dependencies), stateRef, chatReadScope, pendingDataWrites, persisted, dispatched,
    respond(value) { respond = value; } };
}

test('blocked private chat cannot send with empty, own-only or legacy history', async () => {
  for (const [metadata, history] of [
    [{ participantUserIds: ['user', 'blocked'] }, []],
    [{ participantUserIds: ['user', 'blocked'] }, [{ authorId: 'user' }]],
    [{ participantUserIds: undefined, participantIds: ['user', 'blocked'] }, []],
    [{ participantUserIds: undefined }, [{ authorId: 'blocked' }]],
  ]) {
    const f = await guardedSend();
    Object.assign(f.stateRef.current.messages[0], metadata);
    f.stateRef.current.conversations.chat = history;
    const result = await f.send('chat', 'Syntetiskt utkast');
    assert.equal(result.success, false);
    assert.match(result.reason, /blockerat/);
    assert.equal(f.persisted.length, 0);
    assert.equal(f.dispatched.length, 0);
  }
});

test('unblocked metadata takes precedence and groups still send with blocked participants', async () => {
  for (const chatKind of ['direct', 'stable', 'custom']) {
    const f = await guardedSend();
    Object.assign(f.stateRef.current.messages[0], { chatKind, group: chatKind !== 'direct', participantUserIds: ['user', chatKind === 'direct' ? 'peer' : 'blocked'] });
    f.stateRef.current.conversations.chat = [{ authorId: 'blocked' }];
    assert.equal((await f.send('chat', 'Syntetiskt meddelande')).success, true);
    assert.equal(f.persisted.length, 1);
    assert.equal(f.dispatched.length, 1);
  }
});

test('stale account/session cannot begin sending', async () => {
  for (const identity of [{ sessionUserId: null }, { sessionUserId: 'other' }, { currentUserId: 'other' }]) {
    const f = await guardedSend(identity);
    assert.equal((await f.send('chat', 'Utkast')).success, false);
    assert.equal(f.persisted.length, 0);
  }
});

for (const chatKind of ['direct', 'stable']) {
  for (const change of ['logout', 'account', 'account ABA']) {
    test(`late ${chatKind} send acknowledgement after ${change} cannot append old account data`, async () => {
      const f = await guardedSend();
      Object.assign(f.stateRef.current.messages[0], { chatKind, group: chatKind === 'stable' });
      let finish;
      f.respond(message => new Promise(resolve => { finish = () => resolve({ success: true, data: message }); }));
      const pending = f.send('chat', 'Tidigare kontos meddelande');
      assert.equal(f.persisted.length, 1);
      f.stateRef.current = { ...f.stateRef.current, currentUserId: 'other', sessionUserId: change === 'logout' ? null : 'other', messages: [] };
      f.chatReadScope.current = { userId: change === 'logout' ? null : 'other', epoch: 1 };
      if (change === 'account ABA') {
        f.stateRef.current = { ...f.stateRef.current, currentUserId: 'user', sessionUserId: 'user' };
        f.chatReadScope.current = { userId: 'user', epoch: 2 };
      }
      finish();
      const result = await pending;
      assert.equal(result.success, false);
      assert.match(result.reason, /Kontot har ändrats/);
      assert.equal(f.dispatched.length, 0);
      assert.equal(f.pendingDataWrites.current.size, 0);
    });
  }
}

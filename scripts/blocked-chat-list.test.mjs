import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
import ts from 'typescript';

const source = await readFile(new URL('../app/(tabs)/messages/index.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('messages.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const screen = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'MessagesScreen');

async function callback(name, dependencies) {
  const declaration = screen.body.statements.filter(ts.isVariableStatement)
    .flatMap(node => [...node.declarationList.declarations])
    .find(node => node.name.getText(ast) === name);
  assert.ok(declaration, `Missing actual screen callback: ${name}`);
  const { outputText } = ts.transpileModule(`export default ({${Object.keys(dependencies).join(',')}}) => (${declaration.initializer.arguments[0].getText(ast)});`, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
}

function preview(changes = {}) {
  return {
    id: 'direct', title: 'Medlem', subtitle: 'Privat chatt', description: '', timeAgo: '',
    group: false, chatKind: 'direct', participantUserIds: ['me', 'blocked'],
    participantIds: ['me', 'blocked'], readMessageIds: [], unreadMessageIds: [],
    ...changes,
  };
}

async function visibleIds(item, history = [], blockedUserIds = ['blocked']) {
  const isBlockedPrivateConversation = await callback('isBlockedPrivateConversation', {
    conversations: { [item.id]: history }, currentUserId: 'me', blockedUserIds,
  });
  const activeMessages = await callback('activeMessages', {
    messages: [item], currentStableId: 'stable', filter: 'all', isBlockedPrivateConversation,
  });
  return activeMessages().map(message => message.id);
}

test('blocked direct chat stays hidden with empty or own-only history', async () => {
  for (const history of [[], [{ id: 'sent', authorId: 'me' }], [{ id: 'received', authorId: 'blocked' }]]) {
    assert.deepEqual(await visibleIds(preview(), history), []);
  }
});

test('QA previews with participantIds also hide an empty blocked direct chat', async () => {
  assert.deepEqual(await visibleIds(preview({ participantUserIds: undefined, group: undefined })), []);
});

test('unblocked direct participant remains visible and participant metadata takes precedence', async () => {
  const item = preview({ participantUserIds: ['me', 'peer'], participantIds: ['me', 'peer'] });
  assert.deepEqual(await visibleIds(item, [{ id: 'old', authorId: 'blocked' }]), ['direct']);
  assert.deepEqual(await visibleIds(preview(), [], []), ['direct']);
});

test('stable and custom groups remain visible with blocked participants', async () => {
  for (const chatKind of ['stable', 'custom']) {
    assert.deepEqual(await visibleIds(preview({ group: true, chatKind, stableId: 'stable' })), ['direct']);
  }
});

test('legacy previews without participant metadata fall back to message authors', async () => {
  const item = preview({ participantUserIds: undefined, participantIds: undefined });
  assert.deepEqual(await visibleIds(item, [{ id: 'received', authorId: 'blocked' }]), []);
  assert.deepEqual(await visibleIds(item, [{ id: 'received', authorId: 'peer' }]), ['direct']);
  assert.deepEqual(await visibleIds(item, [{ id: 'sent', authorId: 'me' }]), ['direct']);
  assert.deepEqual(await visibleIds(item), ['direct']);
});

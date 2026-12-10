import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
import ts from 'typescript';

const source = await readFile(new URL('../context/AppDataContext.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('AppDataContext.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const provider = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'AppDataProvider');
const declarations = provider.body.statements.filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations]);

async function mountDemo(qaDemoBlockedUsers, userId = 'demo-user') {
  const stateRef = { current: { currentUserId: '', sessionUserId: null, currentStableId: '', messages: [], conversations: {}, blockedUserIds: [] } };
  const dependencies = {
    stateRef, qaDemoBlockedUsers, isQaDemoMode: true, user: { id: userId },
    chatReadScope: { current: { userId, epoch: 0 } }, pendingDataWrites: { current: new Set() },
    dataWriteVersion: { current: 0 }, refreshRequestId: { current: 0 },
    createQaDemoState: () => ({ currentUserId: userId, sessionUserId: userId, currentStableId: 'demo-stable',
      messages: [], conversations: {}, assignments: [], blockedUserIds: [] }),
    readDemoSchedule: () => ({ assignments: [], templates: [], periods: [] }),
    dispatch: action => { stateRef.current = { ...stateRef.current, ...action.payload }; },
    setHydrating() {}, setRefreshing() {}, setRefreshError() {}, setLastRefreshedAt() {},
    supabase: { from() { assert.fail('The offline demo must not contact a provider'); } },
    reportPersistErrorRef: { current() { assert.fail('A local demo block must succeed'); } },
  };
  const names = ['loadAppData', 'blockUser', 'unblockUser'];
  const callbacks = names.map(name => `${name}: (${declarations.find(node => node.name.getText(ast) === name).initializer.arguments[0].getText(ast)})`).join(',');
  const { outputText } = ts.transpileModule(`export default ({${Object.keys(dependencies).join(',')}}) => ({${callbacks}});`, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const actions = (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
  assert.equal((await actions.loadAppData({ reason: 'init' })).success, true);
  return { ...actions, stateRef };
}

test('demo block survives refresh and a newly mounted provider in the same document', async () => {
  const cache = new Map();
  const first = await mountDemo(cache);
  assert.equal((await first.blockUser('demo-peer')).success, true);
  assert.deepEqual(first.stateRef.current.blockedUserIds, ['demo-peer']);
  assert.equal((await first.loadAppData()).success, true);
  assert.deepEqual(first.stateRef.current.blockedUserIds, ['demo-peer']);
  const remounted = await mountDemo(cache);
  assert.deepEqual(remounted.stateRef.current.blockedUserIds, ['demo-peer']);
});

test('demo unblock survives another provider remount', async () => {
  const cache = new Map([['demo-user', ['demo-peer']]]);
  const first = await mountDemo(cache);
  assert.equal((await first.unblockUser('demo-peer')).success, true);
  const remounted = await mountDemo(cache);
  assert.deepEqual(remounted.stateRef.current.blockedUserIds, []);
  assert.deepEqual(cache.get('demo-user'), []);
});

test('demo block cache belongs to its account and hydration does not alias its array', async () => {
  const cache = new Map([['demo-user', ['demo-peer']]]);
  const other = await mountDemo(cache, 'other-demo-user');
  assert.deepEqual(other.stateRef.current.blockedUserIds, []);
  const owner = await mountDemo(cache);
  assert.deepEqual(owner.stateRef.current.blockedUserIds, ['demo-peer']);
  owner.stateRef.current.blockedUserIds.push('local-only');
  assert.deepEqual(cache.get('demo-user'), ['demo-peer']);
});

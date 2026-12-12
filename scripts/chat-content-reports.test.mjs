import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
import ts from 'typescript';

async function loadCallback(name, dependencies, file = '../context/AppDataContext.tsx') {
  const source = await readFile(new URL(file, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let initializer;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) initializer = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(initializer, name);
  const callback = ts.isCallExpression(initializer) ? initializer.arguments[0] : initializer;
  const { outputText } = ts.transpileModule(
    `export default ({ ${Object.keys(dependencies).join(', ')} }) => (${callback.getText(ast)});`,
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
  );
  return (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
}

function reportFixture({ insertResult = { error: null }, overrides = {} } = {}) {
  const inserts = [];
  const persistErrors = [];
  const supabase = {
    from(table) {
      assert.equal(table, 'content_reports');
      return {
        insert(payload) {
          inserts.push(payload);
          return Promise.resolve(insertResult);
        },
      };
    },
  };
  const stateRef = {
    current: {
      currentUserId: 'user',
      sessionUserId: 'user',
      currentStableId: 'stable',
      messages: [{ id: 'chat', title: 'Stallet', stableId: 'stable', chatKind: 'stable', group: true }],
      conversations: {
        chat: [
          { id: 'msg-mine', conversationId: 'chat', authorId: 'user', text: 'Mitt', timestamp: '2026-12-12T08:00:00Z' },
          { id: 'msg-peer', conversationId: 'chat', authorId: 'peer', text: 'Hej', timestamp: '2026-12-12T08:01:00Z' },
        ],
      },
    },
  };
  return {
    inserts,
    persistErrors,
    dependencies: {
      stateRef,
      generateId: () => 'report-id',
      isQaDemoMode: false,
      supabase,
      reportPersistErrorRef: { current: (...args) => persistErrors.push(args) },
      ...overrides,
    },
  };
}

test('reportMessage rejects own messages and missing targets without writing', async () => {
  const f = reportFixture();
  const reportMessage = await loadCallback('reportMessage', f.dependencies);
  assert.equal((await reportMessage({
    conversationId: 'chat', messageId: 'msg-mine', category: 'spam',
  })).success, false);
  assert.equal((await reportMessage({
    conversationId: 'missing', messageId: 'msg-peer', category: 'spam',
  })).success, false);
  assert.equal((await reportMessage({
    conversationId: 'chat', messageId: 'missing', category: 'spam',
  })).success, false);
  assert.equal(f.inserts.length, 0);
});

test('reportMessage inserts categorized chat report with optional details', async () => {
  const f = reportFixture();
  const reportMessage = await loadCallback('reportMessage', f.dependencies);
  const result = await reportMessage({
    conversationId: 'chat',
    messageId: 'msg-peer',
    category: 'harassment',
    details: '  Upprepade kränkningar  ',
  });
  assert.equal(result.success, true);
  assert.equal(f.inserts.length, 1);
  assert.deepEqual(f.inserts[0], {
    id: 'report-id',
    stable_id: 'stable',
    reporter_user_id: 'user',
    target_type: 'message',
    target_id: 'msg-peer',
    conversation_id: 'chat',
    reason: 'Trakasserier — Upprepade kränkningar',
    reason_category: 'harassment',
    details: 'Upprepade kränkningar',
  });
});

test('reportMessage maps duplicate unique violations to Swedish feedback', async () => {
  const f = reportFixture({ insertResult: { error: { code: '23505', message: 'duplicate' } } });
  const reportMessage = await loadCallback('reportMessage', f.dependencies);
  const result = await reportMessage({
    conversationId: 'chat',
    messageId: 'msg-peer',
    category: 'spam',
  });
  assert.equal(result.success, false);
  assert.match(result.reason, /redan rapporterat/);
  assert.equal(f.persistErrors.length, 0);
});

test('reportMessage surfaces offline/persist errors without claiming success', async () => {
  const f = reportFixture({ insertResult: { error: { code: 'PGRST301', message: 'network' } } });
  const reportMessage = await loadCallback('reportMessage', f.dependencies);
  const result = await reportMessage({
    conversationId: 'chat',
    messageId: 'msg-peer',
    category: 'other',
  });
  assert.equal(result.success, false);
  assert.match(result.reason, /nätverket/i);
  assert.equal(f.persistErrors.length, 1);
});

test('chat UI exposes report affordances only through ReportMessageModal + confirmAction', async () => {
  const chat = await readFile(new URL('../app/chat/[id].tsx', import.meta.url), 'utf8');
  assert.match(chat, /ReportMessageModal/);
  assert.match(chat, /confirmAction/);
  assert.match(chat, /onLongPress/);
  assert.match(chat, /Rapportera meddelande/);
  assert.match(chat, /reportMessage\(/);
  assert.doesNotMatch(chat, /Alert\.alert/);
});

test('migration and schema keep message report RLS, uniqueness and Swedish categories', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261212041500_chat_message_content_reports.sql', import.meta.url),
    'utf8',
  );
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  for (const src of [migration, schema]) {
    assert.match(src, /target_type in \('post', 'comment', 'message'\)/);
    assert.match(src, /content_reports_reporter_target_uidx/);
    assert.match(src, /private\.can_access_chat/);
    assert.match(src, /author_id is distinct from/);
    assert.match(src, /inappropriate.*harassment.*spam.*other/s);
  }
  assert.match(migration, /Apply in Supabase before releasing v1\.0\.1/);
});

test('report modal offers Swedish reason categories', async () => {
  const modal = await readFile(new URL('../components/ReportMessageModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /Olämpligt innehåll/);
  assert.match(modal, /Trakasserier/);
  assert.match(modal, /Spam/);
  assert.match(modal, /Annat/);
  assert.match(modal, /Skicka rapport/);
});

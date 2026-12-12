import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
import ts from 'typescript';

async function loadAppFeedbackModule() {
  const source = await readFile(new URL('../lib/appFeedback.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const rewritten = outputText
    .replace(/from ['"]expo-constants['"]/g, 'from "data:text/javascript,export default { expoConfig: { version: \'1.0.0\' }, nativeApplicationVersion: \'1.0.0\' };"')
    .replace(/from ['"]react-native['"]/g, 'from "data:text/javascript,export const Platform = { OS: \'ios\' };"')
    .replace(/from ['"]@\/lib\/ids['"]/g, 'from "data:text/javascript,export function generateId(){ return \'feedback-id\'; }"')
    .replace(
      /from ['"]@\/lib\/supabase['"]/g,
      'from "data:text/javascript,export const supabase = { from(){ throw new Error(\'default client unused\'); } };"',
    );
  return import(`data:text/javascript;base64,${Buffer.from(rewritten).toString('base64')}`);
}

test('feedback categories stay Swedish-labeled and mapped for persistence', async () => {
  const mod = await loadAppFeedbackModule();
  assert.deepEqual(
    mod.FEEDBACK_CATEGORY_OPTIONS.map((item) => [item.category, item.label]),
    [
      ['bug', 'Bugg'],
      ['improvement', 'Förbättring'],
      ['feature', 'Önskemål'],
      ['other', 'Övrigt'],
    ],
  );
});

test('validateFeedbackForm requires category and non-empty trimmed message', async () => {
  const mod = await loadAppFeedbackModule();
  assert.equal(mod.validateFeedbackForm({ category: null, message: 'Hej' }), mod.FEEDBACK_CATEGORY_REQUIRED);
  assert.equal(mod.validateFeedbackForm({ category: 'bug', message: '   ' }), mod.FEEDBACK_MESSAGE_REQUIRED);
  assert.equal(mod.validateFeedbackForm({ category: 'feature', message: '  Ny filter  ' }), null);
});

test('submitAppFeedback inserts auto-captured context via Supabase', async () => {
  const mod = await loadAppFeedbackModule();
  const inserts = [];
  const client = {
    from(table) {
      assert.equal(table, 'app_feedback');
      return {
        insert(payload) {
          inserts.push(payload);
          return Promise.resolve({ error: null });
        },
      };
    },
  };

  const result = await mod.submitAppFeedback(
    {
      category: 'improvement',
      message: '  Snabbare laddning  ',
      userId: 'user-1',
      stableId: 'stable-1',
      screen: '/settings',
      appVersion: '1.0.0',
      platform: 'ios',
    },
    client,
  );

  assert.equal(result.success, true);
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0], {
    id: 'feedback-id',
    user_id: 'user-1',
    stable_id: 'stable-1',
    category: 'improvement',
    message: 'Snabbare laddning',
    screen: '/settings',
    app_version: '1.0.0',
    platform: 'ios',
  });
});

test('submitAppFeedback allows null stable_id and rejects unauthenticated users', async () => {
  const mod = await loadAppFeedbackModule();
  const inserts = [];
  const client = {
    from() {
      return {
        insert(payload) {
          inserts.push(payload);
          return Promise.resolve({ error: null });
        },
      };
    },
  };

  const missingUser = await mod.submitAppFeedback(
    { category: 'other', message: 'Hej', userId: null, screen: '/' },
    client,
  );
  assert.equal(missingUser.success, false);
  assert.equal(missingUser.reason, mod.FEEDBACK_AUTH_ERROR);
  assert.equal(inserts.length, 0);

  const ok = await mod.submitAppFeedback(
    {
      category: 'bug',
      message: 'Krasch',
      userId: 'user-2',
      stableId: '   ',
      screen: '/calendar',
      platform: 'web',
    },
    client,
  );
  assert.equal(ok.success, true);
  assert.equal(inserts[0].stable_id, null);
  assert.equal(inserts[0].platform, 'web');
});

test('submitAppFeedback surfaces a Swedish error when insert fails', async () => {
  const mod = await loadAppFeedbackModule();
  const client = {
    from() {
      return {
        insert() {
          return Promise.resolve({ error: { code: 'PGRST301', message: 'network' } });
        },
      };
    },
  };
  const result = await mod.submitAppFeedback(
    { category: 'bug', message: 'Fel', userId: 'user-1' },
    client,
  );
  assert.equal(result.success, false);
  assert.equal(result.reason, mod.FEEDBACK_GENERIC_ERROR);
});

test('UI entry points and modal expose Skicka feedback without cluttering primary tabs', async () => {
  const more = await readFile(new URL('../components/MoreMenu.tsx', import.meta.url), 'utf8');
  const settings = await readFile(new URL('../app/settings/index.tsx', import.meta.url), 'utf8');
  const modal = await readFile(new URL('../components/FeedbackModal.tsx', import.meta.url), 'utf8');
  const layout = await readFile(new URL('../app/_layout.tsx', import.meta.url), 'utf8');

  assert.match(more, /Skicka feedback/);
  assert.match(more, /action: 'feedback'/);
  assert.match(more, /useFeedbackOptional/);
  assert.match(settings, /Skicka feedback/);
  assert.match(settings, /action: 'feedback'/);
  assert.match(modal, /Skicka feedback/);
  assert.match(modal, /FEEDBACK_CATEGORY_OPTIONS/);
  assert.match(modal, /submitAppFeedback/);
  assert.match(modal, /Tack för din feedback!|FEEDBACK_SUCCESS_MESSAGE/);
  assert.match(layout, /FeedbackProvider/);
  assert.doesNotMatch(more, /title: 'Hästar'/);
});

test('migration and schema keep app_feedback RLS, indexes and categories', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261212094500_app_feedback.sql', import.meta.url),
    'utf8',
  );
  const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  for (const src of [migration, schema]) {
    assert.match(src, /create table if not exists public\.app_feedback/);
    assert.match(src, /category in \('bug', 'improvement', 'feature', 'other'\)/);
    assert.match(src, /app_feedback_user_created_idx/);
    assert.match(src, /app_feedback_insert_own/);
    assert.match(src, /app_feedback_select_own/);
    assert.match(src, /user_id = \(select auth\.uid\(\)\)/);
    assert.match(src, /grant select, insert on table public\.app_feedback to authenticated/);
  }
});

import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function compile(source, dependencies) {
  const { outputText } = ts.transpileModule(`export default ({ ${Object.keys(dependencies).join(', ')} }) => { ${source} };`, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  });
  return (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).default(dependencies);
}

async function renderGate(segments, options = {}) {
  const source = await readFile(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('layout.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const gate = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'OnboardingGate');
  assert.ok(gate, 'Exercise the actual app navigation gate.');
  const redirects = [];
  const state = options.state ?? { currentStableId: 'stable', currentUserId: 'owner', users: { owner: { onboardingDismissed: false } } };
  const dependencies = {
    React: { createElement: (type, props, ...children) => ({ type, props, children }), useEffect: callback => callback() },
    useAuth: () => ({ session: { user: { id: 'owner' } }, loading: false }),
    useAppData: () => ({ hydrating: false, refreshing: false, refreshError: null,
      derived: { canManageOnboardingAny: true, onboardingComplete: false }, state, actions: {}, ...options }),
    useSegments: () => segments, useGlobalSearchParams: () => options.searchParams ?? {},
    useRouter: () => ({ replace: route => redirects.push(route) }),
    LoadingOverlay: 'LoadingOverlay', View: 'View', Text: 'Text', ActivityIndicator: 'ActivityIndicator', TouchableOpacity: 'TouchableOpacity',
    StyleSheet: { absoluteFill: {} }, loadingStyles: {}, errorStyles: {},
  };
  const component = await compile(`return (${gate.getText(ast)});`, dependencies);
  return { redirects, tree: component({ children: 'Requested screen' }) };
}

function texts(tree) {
  if (!tree || typeof tree !== 'object') return typeof tree === 'string' ? [tree] : [];
  return tree.children.flatMap(texts);
}

test('the actual later exit persists dismissal and stays on Idag after the gate runs', async () => {
  const source = await readFile(new URL('../components/OnboardingShell.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('shell.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'handleExit') callback = node.initializer.arguments[0];
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(callback);
  const state = { currentStableId: 'stable', currentUserId: 'owner', users: { owner: { onboardingDismissed: false } } };
  const routes = [];
  const exit = await compile(`return (${callback.getText(ast)});`, {
    onExit: undefined, allowExit: true, exitRoute: '/(tabs)/(today)',
    actions: { setOnboardingDismissed: value => { state.users.owner.onboardingDismissed = value; return { success: true }; } },
    router: { replace: route => routes.push(route) },
  });
  exit();
  assert.equal(state.users.owner.onboardingDismissed, true);
  assert.deepEqual(routes, ['/(tabs)/(today)']);
  assert.deepEqual((await renderGate(['(tabs)', '(today)'], { state })).redirects, []);
});

test('an undismissed incomplete owner still starts onboarding and can resume it explicitly after dismissal', async () => {
  assert.deepEqual((await renderGate(['(tabs)', '(today)'])).redirects, ['/(onboarding)/setup']);
  const state = { currentStableId: 'stable', currentUserId: 'owner', users: { owner: { onboardingDismissed: true } } };
  assert.deepEqual((await renderGate(['(onboarding)', 'setup'], { state })).redirects, []);
});

test('own settings remain accessible before onboarding is complete, including an unavailable stable', async () => {
  for (const segments of [['settings'], ['settings', 'account'], ['settings', 'notifications']]) {
    assert.deepEqual((await renderGate(segments)).redirects, []);
    const result = await renderGate(segments, { hydrating: true, refreshError: 'Offline stable',
      state: { currentStableId: '', currentUserId: '', users: {} } });
    assert.deepEqual(result.redirects, []);
    assert.ok(texts(result.tree).includes('Requested screen'));
    assert.ok(!texts(result.tree).includes('Kunde inte hämta stallet'));
    assert.ok(!texts(result.tree).includes('Hämtar ditt stall…'));
  }
});

test('calendar exception and nonowner onboarding guard remain scoped to their existing routes', async () => {
  assert.deepEqual((await renderGate(['(tabs)', 'calendar'], { searchParams: { fromOnboarding: '1' } })).redirects, []);
  assert.deepEqual((await renderGate(['(tabs)', 'calendar'])).redirects, ['/(onboarding)/setup']);
  const derived = { canManageOnboardingAny: false, onboardingComplete: false };
  assert.deepEqual((await renderGate(['(onboarding)', 'setup'], { derived })).redirects, ['/']);
  assert.deepEqual((await renderGate(['(onboarding)', 'join'], { derived })).redirects, []);
});

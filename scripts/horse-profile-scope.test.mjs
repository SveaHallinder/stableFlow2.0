import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { URL } from 'node:url';
import ts from 'typescript';

function screenHarness(horseStableCanEdit, hasHorseStableAccess = true) {
  const values = [];
  let cursor = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useState(initial) {
      const index = cursor++;
      if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
      return [values[index], value => { values[index] = typeof value === 'function' ? value(values[index]) : value; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in values)) values[index] = { current: initial };
      return values[index];
    },
    useCallback: callback => callback,
  };
  const horse = { id: 'horse-a', name: 'Saga', stableId: 'stable-a' };
  const membership = [
    ...(hasHorseStableAccess ? [{ stableId: 'stable-a', access: horseStableCanEdit ? 'edit' : 'view' }] : []),
    { stableId: 'stable-b', access: horseStableCanEdit ? 'view' : 'edit' },
  ];
  const state = {
    horses: [horse], currentStableId: 'stable-b', currentUserId: 'viewer',
    users: { viewer: { id: 'viewer', membership } },
    stables: [{ id: 'stable-a', name: 'QA A' }, { id: 'stable-b', name: 'QA B' }],
    paddocks: [], horseDayStatuses: [], rideLogs: [], feedPlans: [], feedChecks: [],
    plannedRides: [], careEvents: [], externalContacts: [],
  };
  const selectedStables = [];
  const actions = { setCurrentStable(id) { selectedStables.push(id); state.currentStableId = id; } };
  const native = new Proxy({ StyleSheet: { create: value => value, hairlineWidth: 1 } }, { get: (target, key) => target[key] ?? key });
  const colors = new Proxy({}, { get: (_, key) => String(key) });
  const require = name => {
    if (name === 'react') return React;
    if (name === 'react-native') return native;
    if (name === 'expo-router') return {
      useLocalSearchParams: () => ({ id: horse.id }),
      useRouter: () => ({ canGoBack: () => true, replace() {}, back() {} }),
      useFocusEffect() {},
    };
    if (name === '@/context/AppDataContext') return { useAppData: () => {
      const canEdit = membership.find(item => item.stableId === state.currentStableId)?.access === 'edit';
      const permissions = { canManageHorses: canEdit, canUpdateHorseStatus: canEdit, canManageRideLogs: canEdit, canManageCareEvents: canEdit };
      return { state, derived: { permissions }, actions };
    } };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { id: 'viewer' } }) };
    if (name === '@/design/softUI') return { useSoftScreen: styles => ({ styles, soft: {}, palette: {} }) };
    if (name === '@/components/theme') return { theme: { colors, gradients: { background: [] }, fonts: {} } };
    if (name === '@/design/tokens') return { color: {}, radius: {} };
    if (name === '@/hooks/useIsDesktopWeb') return { useIsDesktopWeb: () => true };
    if (name === '@/components/ToastProvider') return { useToast: () => ({}) };
    if (name === '@/lib/horseAccess') return { getResponsibleUsersForHorse: () => [] };
    if (name === '@/lib/paddockLinks') return { getHorsePaddocks: () => [], hasUnconfirmedPaddockLinks: () => false };
    if (name === '@/lib/horseAge') return { getHorseAge: () => 7 };
    if (name === '@/lib/seasonSchedule') return { stockholmScheduleNow: () => '2026-10-30' };
    return new Proxy({}, { get: (_, key) => key });
  };
  const module = { exports: {} };
  const source = readFileSync(new URL('../app/(tabs)/(today)/horses/[id].tsx', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText, { module, exports: module.exports, require });
  return { render: () => { cursor = 0; return module.exports.default(); }, selectedStables };
}

function findAll(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(item => findAll(item, predicate));
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...findAll(node.props?.children, predicate)];
}

for (const horseStableCanEdit of [true, false]) {
  test(`different selected stable hides editors before explicit switch, horse edit=${horseStableCanEdit}`, () => {
    const screen = screenHarness(horseStableCanEdit);
    let tree = screen.render();
    assert.equal(findAll(tree, node => node.props?.children?.includes('Hästen tillhör QA A.')).length, 1);
    const editors = new Set(['DailyStatusEditor', 'FeedPlanList', 'PlannedRidesEditor', 'CareEventsEditor']);
    assert.equal(findAll(tree, node => editors.has(node.type?.name)).length, 0);
    assert.deepEqual(screen.selectedStables, [], 'opening the profile must not switch stable automatically');
    const switchButton = findAll(tree, node => node.props?.accessibilityRole === 'button' && node.props?.accessibilityLabel === 'Byt till QA A')[0];
    assert.ok(switchButton, 'member can explicitly select the horse stable');
    switchButton.props.onPress();
    assert.deepEqual(screen.selectedStables, ['stable-a']);
    tree = screen.render();
    const feedEditor = findAll(tree, node => node.type?.name === 'FeedPlanList')[0];
    assert.ok(feedEditor);
    assert.equal(feedEditor.props.canEditDefaults, horseStableCanEdit);
    const statusEditor = findAll(tree, node => node.type?.name === 'DailyStatusEditor')[0];
    assert.equal(statusEditor.props.canEdit, horseStableCanEdit);
  });
}

test('stale horse does not offer switching into a stable without membership', () => {
  const screen = screenHarness(false, false);
  const tree = screen.render();
  assert.equal(findAll(tree, node => node.props?.accessibilityLabel === 'Byt till QA A').length, 0);
  assert.equal(findAll(tree, node => node.type?.name === 'FeedPlanList').length, 0);
  assert.deepEqual(screen.selectedStables, []);
});

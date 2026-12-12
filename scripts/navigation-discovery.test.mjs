import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function renderModule(path, {
  owner = false,
  moreOpenCalls = [],
  pathname = '/',
} = {}) {
  const calls = [];
  const router = {
    push: (route) => calls.push(['push', route]),
    replace: (route) => calls.push(['replace', route]),
    back: () => calls.push(['back']),
    canGoBack: () => false,
  };
  const React = {
    Fragment: 'Fragment',
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useEffect: (effect) => { effect(); },
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    createElement: (type, props, ...children) => {
      const nextProps = { ...props, children: children.flat(Infinity) };
      return typeof type === 'function' ? type(nextProps) : { type, props: nextProps, children: nextProps.children };
    },
  };
  const moreMenu = {
    open: () => moreOpenCalls.push('open'),
    close: () => moreOpenCalls.push('close'),
  };
  const modules = {
    react: { __esModule: true, default: React, ...React },
    'react-native': {
      View: 'View',
      Text: 'Text',
      TouchableOpacity: 'Button',
      Pressable: 'Button',
      ScrollView: 'ScrollView',
      Modal: 'Modal',
      Platform: { OS: 'ios', select: (value) => value.ios ?? value.default },
      useWindowDimensions: () => ({ width: 390, height: 844 }),
      StyleSheet: { create: (value) => value, absoluteFillObject: {}, hairlineWidth: 1 },
    },
    'react-native-safe-area-context': {
      SafeAreaView: 'SafeAreaView',
      useSafeAreaInsets: () => ({ bottom: 20, top: 0, left: 0, right: 0 }),
    },
    'expo-router': {
      useRouter: () => router,
      usePathname: () => pathname,
      useGlobalSearchParams: () => ({}),
      Redirect: 'Redirect',
    },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '@/hooks/useIsDesktopWeb': { useIsDesktopWeb: () => false },
    '@/hooks/useBottomInset': { useBottomInset: () => 120, TAB_BAR_HEIGHT: 64 },
    '@/design/tokens': { space: { screenMargin: 16, tight: 8, default: 16, section: 24, micro: 4, touchTarget: 48 }, typeScale: { xs: 12, sm: 14, md: 16, lg: 20, xl: 24 }, layout: { tabBarHeight: 64 }, color: {}, radius: {} },
    '@/context/AppDataContext': {
      useAppData: () => ({
        state: {
          currentUserId: 'me',
          currentStableId: 'stable',
          stables: [{ id: 'stable', name: 'Stallet' }],
          users: { me: { name: 'Test Person', membership: [] } },
        },
        derived: {
          canManageOnboardingAny: true,
          permissions: { canManageOnboarding: owner },
        },
      }),
    },
    '@/components/theme': { theme: { colors: { background: '#fff', surface: '#fff', surfaceTint: '#f5f5f5', border: '#ddd', primaryText: '#111', secondaryText: '#666', primary: '#09f' }, fonts: { regular: 'Inter', semibold: 'Inter-SemiBold' } } },
    '@/design/system': { systemFonts: { regular: 'Inter', medium: 'Inter-Medium', semibold: 'Inter-SemiBold' }, systemPalette: { textPrimary: '#111', textSecondary: '#666', surfaceAlt: '#eee' } },
    '@/components/Primitives': { Card: 'Card', HeaderIconButton: 'HeaderIconButton', HeaderActionButton: 'HeaderActionButton', Button: 'Button', Chip: 'Chip', SectionHeader: 'SectionHeader', ListRow: 'ListRow' },
    '@/components/Avatar': { Avatar: 'Avatar' },
    '@/components/AppIcon': { AppIcon: 'AppIcon' },
    '@/components/DesktopNav': { DesktopNav: 'DesktopNav' },
    '@/components/ScreenHeader': { ScreenHeader: 'ScreenHeader' },
    '@/components/MoreMenu': {
      useMoreMenuOptional: () => moreMenu,
      useMoreMenu: () => moreMenu,
      MoreMenuProvider: ({ children }) => children,
    },
    '@/components/BottomSheet': { BottomSheet: 'BottomSheet' },
    '@/components/FAB': { FAB: 'FAB' },
    '@/components/SegmentedControl': { SegmentedControl: 'SegmentedControl' },
    '@/components/ListSkeleton': { ListSkeleton: 'ListSkeleton' },
    '@/lib/legalLinks': { PRIVACY_POLICY_URL: 'https://example.test/privacy', SUPPORT_URL: 'https://example.test/support' },
    '@/lib/haptics': { triggerHapticSafe: () => {}, triggerHaptic: async () => {} },
  };
  const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  new Function('require', 'exports', outputText)((name) => modules[name] ?? { default: 'Svg' }, exports);
  return { exports, calls, moreOpenCalls, router };
}

function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  return [node, ...(node.children ?? []).flatMap(nodes)];
}

test('root header names Mer and opens the more sheet instead of a full-screen menu', () => {
  const moreOpenCalls = [];
  const { exports, calls } = renderModule('components/ScreenHeader.tsx', { moreOpenCalls });
  const tree = exports.ScreenHeader({ title: 'Idag' });
  const button = nodes(tree).find((node) => node.props?.accessibilityLabel === 'Öppna mer');
  assert.ok(button, 'Header must expose a labeled Mer entry');
  assert.ok(nodes(button).some((node) => node.children?.includes('Mer')));
  button.props.onPress();
  assert.deepEqual(moreOpenCalls, ['open']);
  assert.deepEqual(calls, []);
});

test('more sheet keeps secondary destinations and omits duplicate bottom tabs', () => {
  const source = readFileSync(new URL('../components/MoreMenu.tsx', import.meta.url), 'utf8');
  for (const kept of ['Medlemmar', 'Hagar', 'Kontakter', 'Mina fasta pass', 'Kontoinställningar', 'Notiser', 'Integritetspolicy', 'Support', 'Gå med i ett annat stall', 'Mitt stall', 'Min profil']) {
    assert.ok(source.includes(kept), `Missing ${kept}`);
  }
  for (const removed of ["title: 'Hästar'", "title: 'Schema'", "title: 'Chatt'", "title: 'Flöde'"]) {
    assert.ok(!source.includes(removed), `Duplicate tab link still present: ${removed}`);
  }
});

test('legacy /menu route redirects home and opens the more sheet', () => {
  const moreOpenCalls = [];
  const { exports } = renderModule('app/menu.tsx', { moreOpenCalls });
  const tree = exports.default();
  assert.ok(nodes(tree).some((node) => node.type === 'Redirect' && node.props?.href === '/'));
  assert.deepEqual(moreOpenCalls, ['open']);
});

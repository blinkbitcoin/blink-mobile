import { render } from '@testing-library/react-native';
import type * as React from 'react';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

// Every provider is replaced by a View that carries its name, and every leaf by
// a Text, so the test can read back how App nests and orders them.
function mockProvider(name: string) {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Provider = ({ children }: { children?: React.ReactNode }) =>
    ReactActual.createElement(View, { testID: name }, children);
  Provider.displayName = name;
  return Provider;
}

function mockLeaf(name: string) {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const Leaf = () => ReactActual.createElement(Text, { testID: name }, name);
  Leaf.displayName = name;
  return Leaf;
}

jest.mock('intl-pluralrules', () => ({}));
jest.mock('node-libs-react-native/globals', () => ({}));
jest.mock('react-native-url-polyfill/auto', () => ({}));
jest.mock('@app/i18n/mapping', () => ({}));
jest.mock('@app/utils/logs', () => ({}));
jest.mock('@react-native-firebase/app', () => ({}));
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {}),
);

jest.mock('react-native-gesture-handler', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    GestureHandlerRootView: ({ children, style }: { children?: React.ReactNode; style?: object }) =>
      ReactActual.createElement(View, { testID: 'GestureHandlerRootView', style }, children),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const initialWindowMetrics = {
    frame: { x: 0, y: 0, width: 390, height: 844 },
    insets: { top: 47, left: 0, right: 0, bottom: 34 },
  };
  return {
    initialWindowMetrics,
    SafeAreaProvider: ({
      children,
      initialMetrics,
    }: {
      children?: React.ReactNode;
      initialMetrics?: unknown;
    }) => ReactActual.createElement(View, { testID: 'SafeAreaProvider', initialMetrics }, children),
  };
});

jest.mock('react-native-error-boundary', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      FallbackComponent,
    }: {
      children?: React.ReactNode;
      FallbackComponent?: unknown;
    }) => ReactActual.createElement(View, { testID: 'ErrorBoundary', FallbackComponent }, children),
  };
});

jest.mock('react-native-root-siblings', () => ({
  RootSiblingParent: mockProvider('RootSiblingParent'),
}));

jest.mock('@app/i18n/i18n-react', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ children, locale }: { children?: React.ReactNode; locale: string }) =>
      ReactActual.createElement(View, { testID: 'TypesafeI18n', locale }, children),
  };
});

jest.mock('@app/i18n/i18n-util.sync', () => ({ loadLocale: jest.fn() }));
jest.mock('@app/utils/locale-detector', () => ({
  detectDefaultLocale: jest.fn(() => 'es'),
}));

jest.mock('@app/components/blink-theme-provider', () => ({
  BlinkThemeProvider: mockProvider('BlinkThemeProvider'),
}));
jest.mock('@app/components/blink-toast', () => ({ BlinkToast: mockLeaf('BlinkToast') }));
jest.mock('@app/components/boot-splash-overlay', () => ({
  BootSplashOverlay: mockLeaf('BootSplashOverlay'),
  isBootSplashAnimated: false,
}));
jest.mock('@app/components/notifications/index', () => ({
  NotificationsProvider: mockProvider('NotificationsProvider'),
}));
jest.mock('@app/components/push-notification', () => ({
  PushNotificationComponent: mockLeaf('PushNotificationComponent'),
}));
jest.mock('@app/config/feature-flags-context', () => ({
  FeatureFlagContextProvider: mockProvider('FeatureFlagContextProvider'),
}));
jest.mock('@app/custodial/providers/wallet', () => ({
  CustodialWalletProvider: mockProvider('CustodialWalletProvider'),
}));
jest.mock('@app/custodial/providers/restrictions', () => ({
  CustodialRestrictionsProvider: mockProvider('CustodialRestrictionsProvider'),
}));
jest.mock('@app/screens/account-migration/hooks/use-wind-down-status', () => ({
  WindDownStatusProvider: mockProvider('WindDownStatusProvider'),
}));
jest.mock('@app/custodial/providers/two-factor-enforcement', () => ({
  TwoFactorEnforcementProvider: mockProvider('TwoFactorEnforcementProvider'),
}));
jest.mock('@app/self-custodial/components', () => ({
  AccountModeSyncMount: mockLeaf('AccountModeSyncMount'),
  AutoConvertListenerMount: mockLeaf('AutoConvertListenerMount'),
  DisplayCurrencyFromRegionMount: mockLeaf('DisplayCurrencyFromRegionMount'),
  LaunchCleanupMount: mockLeaf('LaunchCleanupMount'),
  RecoveryBundleListenerMount: mockLeaf('RecoveryBundleListenerMount'),
  SelfCustodialSplashMount: mockLeaf('SelfCustodialSplashMount'),
  TelemetryContextMount: mockLeaf('TelemetryContextMount'),
}));
jest.mock('@app/self-custodial/providers/auto-convert-status', () => ({
  AutoConvertStatusProvider: mockProvider('AutoConvertStatusProvider'),
}));
jest.mock('@app/self-custodial/providers/backup-state', () => ({
  BackupStateProvider: mockProvider('BackupStateProvider'),
}));
jest.mock('@app/self-custodial/providers/wallet', () => ({
  SelfCustodialWalletProvider: mockProvider('SelfCustodialWalletProvider'),
}));
jest.mock('@app/self-custodial/providers/fiat-rates', () => ({
  SelfCustodialFiatRatesProvider: mockProvider('SelfCustodialFiatRatesProvider'),
}));
const mockHydrateSimulatedOutage = jest.fn();
jest.mock('@app/config/simulated-outage', () => ({
  hydrateSimulatedOutage: () => mockHydrateSimulatedOutage(),
}));
const mockHydrateFeatureFlagOverrides = jest.fn();
jest.mock('@app/config/feature-flag-overrides', () => ({
  hydrateFeatureFlagOverrides: () => mockHydrateFeatureFlagOverrides(),
}));
jest.mock('@app/graphql/client', () => ({ BlinkClient: mockProvider('BlinkClient') }));
jest.mock('@app/graphql/network-error-component', () => ({
  NetworkErrorComponent: mockLeaf('NetworkErrorComponent'),
}));
jest.mock('@app/navigation/app-state', () => ({
  AppStateWrapper: mockLeaf('AppStateWrapper'),
}));
jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  NavigationContainerWrapper: mockProvider('NavigationContainerWrapper'),
}));
jest.mock('@app/navigation/root-navigator', () => ({ RootStack: mockLeaf('RootStack') }));
jest.mock('@app/hooks/use-is-small-device', () => ({
  UsableHeightProvider: mockProvider('UsableHeightProvider'),
}));
jest.mock('@app/screens/account-migration/hooks/use-migration-blocker', () => ({
  MigrationBlockerProvider: mockProvider('MigrationBlockerProvider'),
}));
jest.mock('@app/screens/receive-bitcoin-screen/incoming-transaction-splash', () => ({
  IncomingTransactionSplashProvider: mockProvider('IncomingTransactionSplashProvider'),
}));
jest.mock('@app/screens/receive-bitcoin-screen/my-ln-updates-sub', () => ({
  MyLnUpdateSub: mockProvider('MyLnUpdateSub'),
}));
jest.mock('@app/screens/error-screen', () => ({ ErrorScreen: mockLeaf('ErrorScreen') }));
jest.mock('@app/store/persistent-state', () => ({
  PersistentStateProvider: mockProvider('PersistentStateProvider'),
}));
jest.mock('@app/components/actions', () => ({
  ActionsProvider: mockProvider('ActionsProvider'),
  ActionModals: mockLeaf('ActionModals'),
}));
jest.mock('@app/components/enhanced-mode-prompt', () => ({
  EnhancedModePromptProvider: mockProvider('EnhancedModePromptProvider'),
}));
jest.mock('@app/components/restricted-region', () => ({
  RestrictedRegionProvider: mockProvider('RestrictedRegionProvider'),
}));

type Loaded = typeof import('@app/app') & {
  loadLocale: jest.Mock;
  ErrorScreen: unknown;
};

// app.tsx loads the locale at import time, so each test imports a fresh copy,
// and reads the mocks from that same fresh registry.
const loadApp = (): Loaded => {
  let loaded: Loaded | undefined;
  jest.isolateModules(() => {
    loaded = {
      ...jest.requireActual<typeof import('@app/app')>('@app/app'),
      loadLocale: jest.requireMock<{ loadLocale: jest.Mock }>('@app/i18n/i18n-util.sync')
        .loadLocale,
      ErrorScreen: jest.requireMock<{ ErrorScreen: unknown }>('@app/screens/error-screen')
        .ErrorScreen,
    };
  });
  return loaded as Loaded;
};

const ancestorIds = (node: ReactTestInstance): string[] => {
  const ids: string[] = [];
  let current = node.parent;
  while (current) {
    if (typeof current.type === 'string' && current.props.testID) {
      ids.push(current.props.testID);
    }
    current = current.parent;
  }
  return ids.reverse();
};

const PROVIDER_CHAIN = [
  'GestureHandlerRootView',
  'SafeAreaProvider',
  'PersistentStateProvider',
  'TypesafeI18n',
  'BlinkClient',
  'BlinkThemeProvider',
  'FeatureFlagContextProvider',
  'CustodialWalletProvider',
  'CustodialRestrictionsProvider',
  'WindDownStatusProvider',
  'TwoFactorEnforcementProvider',
  'SelfCustodialWalletProvider',
  'SelfCustodialFiatRatesProvider',
  'BackupStateProvider',
  'AutoConvertStatusProvider',
  'ActionsProvider',
  'MigrationBlockerProvider',
  'NavigationContainerWrapper',
  'ErrorBoundary',
  'RootSiblingParent',
];

const SCREEN_LEAVES = [
  'AppStateWrapper',
  'PushNotificationComponent',
  'AutoConvertListenerMount',
  'AccountModeSyncMount',
  'TelemetryContextMount',
  'DisplayCurrencyFromRegionMount',
  'RecoveryBundleListenerMount',
  'LaunchCleanupMount',
  'RootStack',
  'NetworkErrorComponent',
  'ActionModals',
  'SelfCustodialSplashMount',
];

describe('app entry point', () => {
  let logSpy: jest.SpyInstance;
  const originalDev = __DEV__;

  beforeEach(() => {
    jest.clearAllMocks();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
    (global as unknown as { __DEV__: boolean }).__DEV__ = originalDev;
  });

  it('loads only the detected locale when the module is imported', () => {
    const { loadLocale } = loadApp();

    expect(loadLocale).toHaveBeenCalledTimes(1);
    expect(loadLocale).toHaveBeenCalledWith('es');
  });

  it('restores the developer outage and flag overrides before the client is built', () => {
    loadApp();

    expect(mockHydrateSimulatedOutage).toHaveBeenCalledTimes(1);
    expect(mockHydrateFeatureFlagOverrides).toHaveBeenCalledTimes(1);
  });

  it('logs the loaded locale in development builds', () => {
    (global as unknown as { __DEV__: boolean }).__DEV__ = true;

    loadApp();

    expect(logSpy).toHaveBeenCalledWith('Loaded default locale: es');
  });

  it('stays quiet about the locale in release builds', () => {
    (global as unknown as { __DEV__: boolean }).__DEV__ = false;

    const { loadLocale } = loadApp();

    expect(logSpy).not.toHaveBeenCalled();
    expect(loadLocale).toHaveBeenCalledWith('es');
  });
});

describe('App', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('nests the providers in the order the screens depend on', async () => {
    const { App } = loadApp();
    const { getByTestId } = await render(<App />);

    expect(ancestorIds(getByTestId('RootStack'))).toEqual([
      ...PROVIDER_CHAIN,
      'EnhancedModePromptProvider',
      'RestrictedRegionProvider',
      'NotificationsProvider',
      // Payments are heard, and their splash shown, on every screen.
      'IncomingTransactionSplashProvider',
      'MyLnUpdateSub',
      // Screens size themselves from one usable height, the keyboard left out.
      'UsableHeightProvider',
    ]);
  });

  it('renders the screen-level mounts in order inside the notifications provider', async () => {
    const { App } = loadApp();
    const { getByTestId } = await render(<App />);

    const notifications = getByTestId('NotificationsProvider');
    const rendered = notifications
      .queryAll((node) => typeof node.type === 'string' && Boolean(node.props.testID))
      .map((node) => node.props.testID as string)
      .filter((id) => SCREEN_LEAVES.includes(id));

    expect(rendered.filter((id, index) => rendered.indexOf(id) === index)).toEqual(SCREEN_LEAVES);
  });

  it('puts the toast beside the prompts, outside the notifications provider', async () => {
    const { App } = loadApp();
    const { getByTestId } = await render(<App />);

    expect(ancestorIds(getByTestId('BlinkToast'))).toEqual(PROVIDER_CHAIN);
  });

  it('fills the screen with the gesture root', async () => {
    const { App } = loadApp();
    const { getByTestId } = await render(<App />);

    expect(getByTestId('GestureHandlerRootView').props.style).toEqual({ flex: 1 });
  });

  it('seeds the safe area with the window metrics known before the first frame', async () => {
    const { App } = loadApp();
    const { getByTestId } = await render(<App />);

    expect(getByTestId('SafeAreaProvider').props.initialMetrics).toEqual({
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 47, left: 0, right: 0, bottom: 34 },
    });
  });

  it('hands i18n the detected locale', async () => {
    const { App } = loadApp();
    const { getByTestId } = await render(<App />);

    expect(getByTestId('TypesafeI18n').props.locale).toBe('es');
  });

  it('falls back to the error screen when a screen throws', async () => {
    const { App, ErrorScreen } = loadApp();
    const { getByTestId } = await render(<App />);

    expect(getByTestId('ErrorBoundary').props.FallbackComponent).toBe(ErrorScreen);
  });
});

import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { fonts } from '@app/rne-theme/fonts';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type * as React from 'react';
import { StyleSheet, View } from 'react-native';

type ScreenRegistration = {
  name: string;
  component: React.ComponentType<Record<string, unknown>>;
  options?: unknown;
};
type RecordedNavigator = {
  props: Record<string, unknown>;
  screens: ScreenRegistration[];
};

/** The real navigators need a container and native screens; these stand-ins only record
 *  what each navigator was handed, which is everything this module decides. */
let mockLastNavigator: RecordedNavigator | undefined;
const mockScreenProps: Record<string, Record<string, unknown>> = {};

/** Function declarations, not consts: jest.mock factories run while the imports above
 *  are still being required, before any module-level const is initialised. */
function MockRecordingNavigator({
  children,
  ...props
}: {
  children?: React.ReactNode;
  [key: string]: unknown;
}) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactModule = require('react');
  /** Fragments are flattened, as the real navigator does with its Screen children. */
  const flatten = (nodes: React.ReactNode): ScreenRegistration[] =>
    ReactModule.Children.toArray(nodes).flatMap(
      (child: React.ReactElement<ScreenRegistration & { children?: React.ReactNode }>) =>
        child.type === ReactModule.Fragment ? flatten(child.props.children) : [child.props],
    );
  mockLastNavigator = { props, screens: flatten(children) };
  return null;
}

function MockNullScreen() {
  return null;
}

function mockNavigatorFactory() {
  return () => ({ Navigator: MockRecordingNavigator, Screen: MockNullScreen });
}

function mockStub(name: string) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text: RNText } = require('react-native');
  const Stub = (props: Record<string, unknown>) => {
    // oxlint-disable-next-line react/immutability -- the stub exists to record the props each screen was rendered with into a store the jest.mock factory can reach; recording from an effect instead would miss renders that never commit
    mockScreenProps[name] = props;
    return <RNText>{name}</RNText>;
  };
  return Stub;
}

function mockStubModule(names: string[], withDefault?: string) {
  const mod: Record<string, unknown> = { __esModule: true };
  names.forEach((name) => {
    mod[name] = mockStub(name);
  });
  if (withDefault) mod.default = mockStub(withDefault);
  return mod;
}

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: mockNavigatorFactory(),
}));
jest.mock('@react-navigation/bottom-tabs', () => ({
  createBottomTabNavigator: mockNavigatorFactory(),
}));

const mockSetParams = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ setParams: mockSetParams }),
  /** The home gate reads the root stack: nothing open above the home. */
  useNavigationState: (selector: (state: { routes: { name: string }[] }) => unknown) =>
    selector({ routes: [{ name: 'Primary' }] }),
}));

const mockColors = {
  textOnBackground: '#000001',
  backgroundDefault: '#fffffe',
  accent: '#ff0001',
  textMuted: '#222222',
  neutral: '#444444',
  _blue: '#0000ff',
  staticWhite: '#ffffff',
};
jest.mock('@rn-vui/themed', () => ({
  makeStyles: (factory: (theme: { colors: typeof mockColors }) => unknown) => () =>
    factory({ colors: mockColors }),
  useTheme: () => ({ theme: { colors: mockColors } }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 34 }),
}));

jest.mock('@app/i18n/i18n-react', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { loadLocale: load } = require('@app/i18n/i18n-util.sync');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { i18nObject: make } = require('@app/i18n/i18n-util');
  load('en');
  const LL = make('en');
  return { useI18nContext: () => ({ LL }) };
});

let mockIsAuthed = false;
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

let mockActiveAccountId: string | undefined;
jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: { activeAccountId: mockActiveAccountId },
  }),
}));

let mockUnavailable = false;
jest.mock('@app/self-custodial/hooks/use-unavailable', () => ({
  useSelfCustodialUnavailable: () => mockUnavailable,
}));

let mockBlockerVisible = false;
jest.mock('@app/screens/account-migration/hooks/use-migration-blocker', () => ({
  useMigrationBlocker: () => ({ isVisible: mockBlockerVisible }),
}));

const mockResumeCompletedMigration = jest.fn();
jest.mock('@app/screens/account-migration/hooks/use-resume-completed-migration', () => ({
  useResumeCompletedMigration: () => mockResumeCompletedMigration(),
}));

jest.mock('@app/self-custodial/components', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    OfflineGate: ({ children }: { children: React.ReactNode }) => (
      <RNView testID="offline-gate">{children}</RNView>
    ),
  };
});

jest.mock('@app/screens/account-migration/wind-down-receive-gate', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    WindDownReceiveGate: ({ children }: { children: React.ReactNode }) => (
      <RNView testID="wind-down-receive-gate">{children}</RNView>
    ),
  };
});

/** Each factory returns a tagged function so a test can tell which one a header received. */
jest.mock('@app/components/header-back-control/header-back-control', () => {
  const tagged = (config?: { canGoBack?: boolean }) => {
    const headerLeft = () => null;
    headerLeft.config = config;
    return headerLeft;
  };
  return {
    headerBackControl: jest.fn(tagged),
    defaultHeaderBack: tagged(),
    suppressedHeaderBack: tagged({ canGoBack: false }),
    HeaderBackOverlay: ({ children }: { children: React.ReactNode }) => {
      const { View } = jest.requireActual('react-native');
      return <View testID="header-back-overlay">{children}</View>;
    },
  };
});
jest.mock('@app/components/header-close-control', () => ({
  // A close that pops back to the Home under it is told apart from one that navigates.
  headerCloseControlOptions: (params?: { shouldPopTo?: boolean }) => ({
    headerRight: params?.shouldPopTo ? 'close-control-pop' : 'close-control',
  }),
}));
jest.mock('@app/components/header-no-glass', () => ({
  headerRightNoGlass: (renderRight: () => React.ReactNode) => ({
    headerRight: renderRight,
    noGlassMarker: 'no-glass',
  }),
}));

jest.mock('@app/assets/icons/home.svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    __esModule: true,
    default: (props: object) => <RNView testID="home-icon" {...props} />,
  };
});
jest.mock('@app/assets/icons/learn.svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    __esModule: true,
    default: (props: object) => <RNView testID="learn-icon" {...props} />,
  };
});
jest.mock('@app/assets/icons/map.svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    __esModule: true,
    default: (props: object) => <RNView testID="map-icon" {...props} />,
  };
});
jest.mock('@app/assets/icons/scan.svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    __esModule: true,
    default: (props: object) => <RNView testID="scan-icon" {...props} />,
  };
});

jest.mock('@app/screens/authentication-screen/unlock-screen', () => ({
  unlockScreenOptions: 'unlock-screen-options',
}));

jest.mock('@app/screens/conversion-flow', () =>
  mockStubModule([
    'ConversionConfirmationScreen',
    'ConversionDetailsScreen',
    'ConversionSuccessScreen',
  ]),
);
jest.mock('@app/screens/email-login-screen', () =>
  mockStubModule(['EmailLoginInitiateScreen', 'EmailLoginValidateScreen']),
);
jest.mock('@app/screens/email-registration-screen', () =>
  mockStubModule(['EmailRegistrationInitiateScreen', 'EmailRegistrationValidateScreen']),
);
jest.mock('@app/screens/full-onboarding-flow', () => mockStubModule(['FullOnboardingFlowScreen']));
jest.mock('@app/screens/blink-address-screen', () => mockStubModule(['BlinkAddressScreen']));
jest.mock('@app/screens/people-screen/circles/circles-dashboard-screen', () =>
  mockStubModule(['CirclesDashboardScreen']),
);
jest.mock('@app/screens/people-screen/contacts/all-contacts', () =>
  mockStubModule(['AllContactsScreen']),
);
jest.mock('@app/screens/people-screen/tab-icon', () => mockStubModule(['PeopleTabIcon']));
jest.mock('@app/screens/phone-auth-screen', () => ({
  ...mockStubModule(['PhoneLoginInitiateScreen', 'PhoneLoginValidationScreen']),
  ...jest.requireActual('@app/screens/phone-auth-screen/phone-login-initiate-type'),
}));
jest.mock('@app/screens/telegram-login-screen/telegram-login-validate', () =>
  mockStubModule(['TelegramLoginScreen']),
);
jest.mock('@app/screens/phone-auth-screen/phone-registration-input', () =>
  mockStubModule(['PhoneRegistrationInitiateScreen']),
);
jest.mock('@app/screens/phone-auth-screen/phone-registration-validation', () =>
  mockStubModule(['PhoneRegistrationValidateScreen']),
);
jest.mock('@app/screens/receive-bitcoin-screen/receive-screen', () =>
  mockStubModule([], 'ReceiveScreen'),
);
jest.mock('@app/screens/redeem-lnurl-withdrawal-screen/redeem-bitcoin-detail-screen', () =>
  mockStubModule([], 'RedeemBitcoinDetailScreen'),
);
jest.mock('@app/screens/redeem-lnurl-withdrawal-screen/redeem-bitcoin-result-screen', () =>
  mockStubModule([], 'RedeemBitcoinResultScreen'),
);
jest.mock('@app/screens/send-bitcoin-screen/send-bitcoin-completed-screen', () =>
  mockStubModule([], 'SendBitcoinCompletedScreen'),
);
jest.mock('@app/screens/send-bitcoin-screen/send-bitcoin-pending-screen', () =>
  mockStubModule([], 'SendBitcoinPendingScreen'),
);
jest.mock('@app/screens/send-bitcoin-screen/send-bitcoin-confirmation-screen', () =>
  mockStubModule([], 'SendBitcoinConfirmationScreen'),
);
jest.mock('@app/screens/send-bitcoin-screen/send-bitcoin-destination-screen', () =>
  mockStubModule([], 'SendBitcoinDestinationScreen'),
);
jest.mock('@app/screens/send-bitcoin-screen/send-bitcoin-details-screen', () =>
  mockStubModule([], 'SendBitcoinDetailsScreen'),
);
jest.mock('@app/screens/send-bitcoin-screen/merchant-selection-screen', () =>
  mockStubModule(['MerchantSelectionScreen']),
);
jest.mock('@app/screens/lightning-address-screen/set-lightning-address-screen', () =>
  mockStubModule(['SetLightningAddressScreen']),
);
jest.mock('@app/screens/settings-screen/account', () =>
  mockStubModule(['AccountScreen', 'SwitchAccount']),
);
jest.mock('@app/screens/settings-screen/default-wallet', () =>
  mockStubModule(['DefaultWalletScreen']),
);
jest.mock('@app/screens/settings-screen/display-currency-screen', () =>
  mockStubModule(['DisplayCurrencyScreen']),
);
jest.mock('@app/screens/settings-screen/notifications-screen', () =>
  mockStubModule(['NotificationSettingsScreen']),
);
jest.mock('@app/screens/settings-screen/theme-screen', () => mockStubModule(['ThemeScreen']));
jest.mock('@app/screens/settings-screen/fee-rates-screen', () =>
  mockStubModule(['FeeRatesScreen']),
);
jest.mock('@app/screens/settings-screen/transaction-limits-screen', () =>
  mockStubModule(['TransactionLimitsScreen']),
);
// The code screen's copy is a plain function the title reads, so it stays real.
jest.mock('@app/screens/totp-screen', () => ({
  ...mockStubModule([
    'AuthenticatorAppsScreen',
    'AuthenticatorIntroScreen',
    'AuthenticatorProtectedScreen',
    'LoginMethodCodeScreen',
    'SetupKeyBackupScreen',
    'TotpDeleteValidateScreen',
    'TotpLoginValidateScreen',
    'TotpRegistrationInitiateScreen',
    'TotpRegistrationValidateScreen',
  ]),
  loginMethodCodeCopy: jest.requireActual('@app/screens/totp-screen/login-method-code-screen')
    .loginMethodCodeCopy,
}));
// The home gate imports the gate from its own module rather than the folder index.
jest.mock('@app/screens/account-migration/to-non-custodial/migration-gate', () =>
  mockStubModule(['MigrationGate']),
);
jest.mock('@app/screens/two-factor-enforcement', () =>
  mockStubModule([
    'TwoFactorSetupScreen',
    'TwoFactorNonCustodialScreen',
    'TwoFactorProtectionRequiredScreen',
  ]),
);
jest.mock('@app/screens/webview/webview', () => mockStubModule(['WebViewScreen']));
jest.mock('@app/screens/authentication-screen', () =>
  mockStubModule(['AuthenticationCheckScreen', 'AuthenticationScreen', 'LoginMethodScreen']),
);
jest.mock('@app/screens/authentication-screen/pin-screen', () => mockStubModule(['PinScreen']));
jest.mock('@app/screens/earns-map-screen', () => mockStubModule(['EarnMapScreen']));
jest.mock('@app/screens/earns-screen', () => ({
  ...mockStubModule(['EarnQuiz', 'EarnSection']),
  // Its own spec pins the options; here, only that the stack hands it the theme colours.
  earnSectionHeaderOptions: (colors: unknown) => ({ earnSectionHeaderFor: colors }),
}));
jest.mock('@app/screens/earns-screen/section-completed', () =>
  mockStubModule(['SectionCompleted']),
);
jest.mock('@app/screens/account-type-selection', () =>
  mockStubModule(['AccountTypeSelectionScreen']),
);
jest.mock('@app/screens/get-started-screen', () => mockStubModule(['GetStartedScreen']));
jest.mock('@app/screens/unsupported-region-screen', () =>
  mockStubModule(['UnsupportedRegionScreen']),
);
jest.mock('@app/screens/home-screen', () => mockStubModule(['HomeScreen']));
jest.mock('@app/screens/map-screen/map-screen', () => mockStubModule(['MapScreen']));
jest.mock('@app/screens/people-screen', () =>
  mockStubModule(['ContactsDetailScreen', 'PeopleScreen']),
);
jest.mock('@app/screens/price/price-history-screen', () => mockStubModule(['PriceHistoryScreen']));
/** Carries a displayName, so the gate's displayName prefers it over the function name. */
jest.mock('@app/screens/send-bitcoin-screen', () => {
  const mod = mockStubModule(['ScanningQRCodeScreen']) as {
    ScanningQRCodeScreen: React.FC & { displayName?: string };
  };
  mod.ScanningQRCodeScreen.displayName = 'ScanQR';
  return mod;
});
jest.mock('@app/screens/settings-screen', () => mockStubModule(['SettingsScreen']));
jest.mock('@app/screens/settings-screen/language-screen', () => mockStubModule(['LanguageScreen']));
jest.mock('@app/screens/settings-screen/selection-screen', () =>
  mockStubModule(['SelectionScreen']),
);
jest.mock('@app/screens/settings-screen/security-screen', () => mockStubModule(['SecurityScreen']));
jest.mock('@app/screens/transaction-detail-screen', () =>
  mockStubModule(['TransactionDetailScreen']),
);
jest.mock('@app/screens/feature-unavailable/temporarily-unavailable-screen', () =>
  mockStubModule(['TemporarilyUnavailableScreen']),
);
jest.mock('@app/screens/stable-balance-settings-screen', () =>
  mockStubModule(['StableBalanceSettingsScreen']),
);
jest.mock('@app/screens/transaction-history/transaction-history-screen', () =>
  mockStubModule(['TransactionHistoryScreen']),
);
/** Has neither a displayName nor a function name, so the gate falls back to "Screen". */
jest.mock('@app/screens/unclaimed-deposits/unclaimed-deposits-screen', () => {
  const mod = mockStubModule(['UnclaimedDepositsScreen']) as {
    UnclaimedDepositsScreen: React.FC;
  };
  Object.defineProperty(mod.UnclaimedDepositsScreen, 'name', { value: undefined });
  return mod;
});
jest.mock('@app/screens/card-screen/card-dashboard-screen', () =>
  mockStubModule(['CardDashboardScreen']),
);
jest.mock('@app/screens/card-screen/card-fee-schedule-screen', () =>
  mockStubModule(['CardFeeScheduleScreen']),
);
jest.mock('@app/screens/notification-history-screen/notification-history-screen', () =>
  mockStubModule(['NotificationHistoryScreen']),
);
jest.mock('@app/screens/card-screen', () =>
  mockStubModule([
    'CardAddToMobileWalletScreen',
    'CardChangePinScreen',
    'CardCreatePinScreen',
    'OrderCardScreen',
    'ReplaceCardScreen',
    'CardDetailsScreen',
    'CardLimitsScreen',
    'CardOrderOfferScreen',
    'CardPersonalDetailsScreen',
    'CardSettingsScreen',
    'CardShippingAddressScreen',
    'CardStatementsScreen',
    'CardStatusScreen',
    'CardTopUpScreen',
    'CardTransactionDetailsScreen',
    'CardWalletOfferScreen',
  ]),
);
jest.mock('@app/screens/card-screen/onboarding', () =>
  mockStubModule([
    'CardIntroducingScreen',
    'CardDetailsScreen',
    'CardVerifyIdentityScreen',
    'WelcomeOnboardScreen',
    'CardSubscriptionScreen',
    'CardPersonalInformationScreen',
    'CardAcknowledgementScreen',
    'CardPreapprovedScreen',
    'CardDeclinedScreen',
    'CardProcessingScreen',
    'CardApprovedScreen',
    'WelcomeInvestScreen',
    'CompanyValuationScreen',
    'SelectInvestScreen',
    'TermSheetScreen',
    'TransferInvestScreen',
    'InsufficientBalanceScreen',
    'DepositPendingScreen',
  ]),
);
jest.mock('@app/screens/onboarding-screen', () =>
  mockStubModule([
    'WelcomeLevel1Screen',
    'EmailBenefitsScreen',
    'LightningBenefitsScreen',
    'SupportOnboardingScreen',
  ]),
);
jest.mock('@app/screens/self-custodial/onboarding', () =>
  mockStubModule([
    'BackupMethodScreen',
    'CloudBackupScreen',
    'BackupSecurityChecksScreen',
    'BackupPhraseScreen',
    'ViewBackupSecurityChecksScreen',
    'ViewBackupPhraseScreen',
    'BackupPhraseConfirmScreen',
    'BackupSuccessScreen',
    'BundleExportScreen',
    'ChooseExperienceScreen',
    'WalletCreationScreen',
  ]),
);
jest.mock('@app/screens/self-custodial/mode-switch-success-screen', () =>
  mockStubModule(['ModeSwitchSuccessScreen']),
);
jest.mock('@app/screens/self-custodial/onboarding/restore', () =>
  mockStubModule([
    'RestoreMethodScreen',
    'RestorePhraseScreen',
    'CloudRestoreScreen',
    'OperatorUnreachableScreen',
  ]),
);
jest.mock('@app/screens/account-migration', () =>
  mockStubModule([
    'MigrationBalancesOverviewScreen',
    'MigrationContactSupportScreen',
    'MigrationDownloadHistoryScreen',
    'MigrationEntryScreen',
    'MigrationExplainerScreen',
    'MigrationGate',
    'MigrationKeepReceivingScreen',
    'MigrationMerchantToolsScreen',
    'MigrationTransferringFundsScreen',
  ]),
);
jest.mock('@app/screens/accept-t-and-c', () => mockStubModule(['AcceptTermsAndConditionsScreen']));
jest.mock('@app/screens/settings-screen/api-screen', () => mockStubModule(['ApiScreen']));
jest.mock('@app/screens/settings-screen/api/api-key-create-screen', () =>
  mockStubModule(['ApiKeyCreateScreen']),
);
jest.mock('@app/screens/developer-screen', () => mockStubModule(['DeveloperScreen']));

import { headerBackControl } from '@app/components/header-back-control/header-back-control';
import {
  ContactNavigator,
  OnboardingNavigator,
  PhoneLoginNavigator,
  PrimaryNavigator,
  RootStack,
} from '@app/navigation/root-navigator';
import { ChooseExperienceContinueRoute } from '@app/navigation/stack-param-lists';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import { HeaderTitle } from '@react-navigation/elements';

loadLocale('en');
const LL = i18nObject('en');

type TabBarLabel = (props: { color: string; children: string }) => React.ReactElement;
type HeaderTitleRenderer = (props: { children: string; tintColor?: string }) => React.ReactElement;

type HeaderLeft = (() => null) & { config?: { canGoBack?: boolean } };
type Options = Record<string, unknown> & { headerLeft?: HeaderLeft };

const navigatorFor = async (element: React.ReactElement): Promise<RecordedNavigator> => {
  mockLastNavigator = undefined;
  await render(element);
  if (!mockLastNavigator) throw new Error('no navigator rendered');
  return mockLastNavigator;
};

const registration = (nav: RecordedNavigator, name: string): ScreenRegistration => {
  const found = nav.screens.find((s) => s.name === name);
  if (!found) throw new Error(`no screen named ${name}`);
  return found;
};

/** Resolves a registration's options the way the navigator would, calling them with the
 *  route when they are a function. */
const optionsFor = (
  nav: RecordedNavigator,
  name: string,
  params?: Record<string, unknown>,
): Options => {
  const { options } = registration(nav, name);
  if (typeof options === 'function') {
    return options({ route: { key: name, name, params }, navigation: {} }) as Options;
  }
  return options as Options;
};

const sharedHeaderOptions = {
  gestureEnabled: true,
  headerBackTitle: LL.common.back(),
  headerStyle: { backgroundColor: mockColors.backgroundDefault },
  headerTitleStyle: { color: mockColors.textOnBackground, fontFamily: fonts.bold, fontSize: 20 },
  headerBackTitleStyle: { fontFamily: fonts.regular },
  headerTitle: expect.any(Function),
  headerTintColor: mockColors.textOnBackground,
  headerShadowVisible: false,
};

beforeEach(() => {
  mockIsAuthed = false;
  mockActiveAccountId = undefined;
  mockUnavailable = false;
  mockBlockerVisible = false;
  mockSetParams.mockClear();
  mockResumeCompletedMigration.mockClear();
});

describe('module-level header controls', () => {
  /** The shared controls are built once in header-back-control; the navigator only hands
   *  them out, so it builds neither again when it loads. */
  it('builds no default or suppressed back control of its own up front', () => {
    const calls = (headerBackControl as jest.Mock).mock.calls;
    expect(calls).not.toContainEqual([]);
    expect(calls).not.toContainEqual([{ canGoBack: false }]);
  });
});

describe('RootStack', () => {
  it('renders the temporarily unavailable screen instead of any navigator when self-custodial is unavailable', async () => {
    mockUnavailable = true;
    mockLastNavigator = undefined;

    await render(<RootStack />);

    expect(screen.getByText('TemporarilyUnavailableScreen')).toBeTruthy();
    expect(mockLastNavigator).toBeUndefined();
  });

  it('starts at the authentication check even with neither a session nor a stored account', async () => {
    /** The gate hands a device with nothing to unlock on to the landing screen; starting
     *  there instead would put that screen in front of a lock that may still be set. */
    const nav = await navigatorFor(<RootStack />);

    expect(nav.props.initialRouteName).toBe('authenticationCheck');
  });

  it('starts at the authentication check when signed in', async () => {
    mockIsAuthed = true;

    const nav = await navigatorFor(<RootStack />);

    expect(nav.props.initialRouteName).toBe('authenticationCheck');
  });

  it('starts at the authentication check when only a stored account id exists', async () => {
    mockActiveAccountId = 'account-1';

    const nav = await navigatorFor(<RootStack />);

    expect(nav.props.initialRouteName).toBe('authenticationCheck');
  });

  it('hands every screen the shared header options with the default back control', async () => {
    const nav = await navigatorFor(<RootStack />);
    const screenOptions = nav.props.screenOptions as Options;

    expect(screenOptions).toMatchObject(sharedHeaderOptions);
    expect(screenOptions.headerLeft?.config).toBeUndefined();
  });

  it('registers the developer screen while __DEV__ is on', async () => {
    const nav = await navigatorFor(<RootStack />);

    expect(optionsFor(nav, 'developerScreen')).toEqual({ gestureEnabled: false });
    expect(registration(nav, 'developerScreen').component).toBe(
      jest.requireMock('@app/screens/developer-screen').DeveloperScreen,
    );
  });

  it('leaves the developer screen out when the module loads without __DEV__', async () => {
    const g = global as unknown as { __DEV__: boolean };
    const previous = g.__DEV__;
    g.__DEV__ = false;
    try {
      let IsolatedRootStack: React.FC | undefined;
      jest.isolateModules(() => {
        IsolatedRootStack = jest.requireActual<{ RootStack: React.FC }>(
          '@app/navigation/root-navigator',
        ).RootStack;
      });
      if (!IsolatedRootStack) throw new Error('module did not load');

      const nav = await navigatorFor(<IsolatedRootStack />);

      expect(nav.screens.map((s) => s.name)).not.toContain('developerScreen');
      expect(nav.screens.map((s) => s.name)).toContain('security');
    } finally {
      g.__DEV__ = previous;
    }
  });

  it('registers the routes in order, starting with get started and ending with the operator outage', async () => {
    const nav = await navigatorFor(<RootStack />);
    const names = nav.screens.map((s) => s.name);

    expect(names[0]).toBe('getStarted');
    expect(names[names.length - 1]).toBe('selfCustodialOperatorUnreachable');
    expect(names).toHaveLength(new Set(names).size);
    expect(names).toHaveLength(130);
  });

  it('titles static screens from the English copy', async () => {
    const nav = await navigatorFor(<RootStack />);

    const expectations: Record<string, Options> = {
      getStarted: { headerShown: false, title: '' },
      accountTypeSelection: { title: '' },
      unsupportedRegion: { title: '' },
      Primary: { headerShown: false, title: LL.PrimaryScreen.title() },
      scanningQRCode: { title: LL.ScanningQRCodeScreen.title(), headerShown: false },
      // The screen leads with its own send icon and destination, so the bar stays bare.
      sendBitcoinDetails: { headerShown: false },
      merchantSelection: { title: LL.MerchantSelectionScreen.title() },
      sendBitcoinConfirmation: { headerShown: false },
      // The busy-state screen for a pending send: no bar and no swipe back into the send.
      sendBitcoinPending: { headerShown: false, gestureEnabled: false },
      receiveBitcoin: { title: LL.ReceiveScreen.title() },
      setLightningAddress: { title: LL.SetAddressModal.mainTitle() },
      redeemBitcoinDetail: { title: LL.RedeemBitcoinScreen.title() },
      redeemBitcoinResult: { title: LL.RedeemBitcoinScreen.title() },
      conversionDetails: { title: LL.ConversionDetailsScreen.title() },
      conversionConfirmation: { title: LL.ConversionConfirmationScreen.title() },
      conversionSuccess: {
        headerShown: false,
        title: LL.ConversionDetailsScreen.title(),
      },
      earnsSection: { earnSectionHeaderFor: mockColors },
      earnsQuiz: { headerShown: false, animation: 'slide_from_bottom' },
      settings: { title: LL.SettingsScreen.title() },
      addressScreen: { title: '' },
      defaultWallet: { title: LL.DefaultWalletScreen.title() },
      theme: { title: LL.ThemeScreen.title() },
      language: { title: LL.common.languagePreference() },
      currency: { title: LL.SettingsScreen.displayCurrency() },
      security: { title: LL.SecurityScreen.title() },
      sectionCompleted: { headerShown: false, animation: 'slide_from_bottom' },
      phoneFlow: { headerShown: false },
      phoneRegistrationInitiate: { title: LL.common.phoneNumber() },
      phoneRegistrationValidate: { title: LL.common.codeConfirmation() },
      transactionDetail: { headerShown: false },
      unclaimedDepositsScreen: { title: LL.UnclaimedDeposit.screenTitle() },
      transactionHistory: {
        title: LL.TransactionScreen.transactionHistoryTitle(),
        presentation: 'modal',
        animation: 'slide_from_bottom',
        gestureEnabled: false,
      },
      priceHistory: { title: LL.common.bitcoinPrice() },
      accountScreen: { title: LL.common.account() },
      profileScreen: { title: LL.common.accounts() },
      notificationSettingsScreen: { title: LL.NotificationSettingsScreen.title() },
      apiScreen: { title: LL.SettingsScreen.apiAcess() },
      apiKeyCreateScreen: { title: LL.ApiScreen.createTitle() },
      transactionLimitsScreen: { title: LL.common.transactionLimits() },
      feeRatesScreen: { title: LL.FeeRatesScreen.title() },
      acceptTermsAndConditions: { title: LL.AcceptTermsAndConditionsScreen.title() },
      emailRegistrationValidate: { title: LL.common.codeConfirmation() },
      emailLoginInitiate: { title: LL.EmailLoginInitiateScreen.title() },
      emailLoginValidate: { title: LL.common.codeConfirmation() },
      totpRegistrationIntro: { title: '', gestureEnabled: false },
      totpRegistrationApps: { title: '' },
      totpRegistrationInitiate: { title: LL.TotpRegistrationInitiateScreen.title() },
      totpRegistrationValidate: { title: LL.TotpRegistrationValidateScreen.title() },
      totpRegistrationBackup: { title: '', gestureEnabled: false },
      totpRegistrationDone: { title: '' },
      totpLoginValidate: { title: LL.TotpLoginValidateScreen.title() },
      totpDeleteValidate: { title: LL.AccountScreen.totp() },
      webView: { title: 'WebView' },
      fullOnboardingFlow: { title: LL.FullOnboarding.title() },
      notificationHistory: { title: LL.NotificationHistory.title() },
      cardDashboardScreen: { title: LL.CardFlow.CardDashboard.title() },
      cardFeeScheduleScreen: { title: LL.CardFlow.CardFeeSchedule.title() },
      cardDetailsScreen: { title: LL.CardFlow.CardDetails.title() },
      cardLimitsScreen: { title: LL.CardFlow.CardLimits.title() },
      cardAddToMobileWalletScreen: { title: LL.CardFlow.AddToMobileWallet.title() },
      cardPersonalDetailsScreen: { title: LL.CardFlow.PersonalDetails.title() },
      cardSettingsScreen: { title: LL.CardFlow.CardSettings.title() },
      cardStatementsScreen: { title: LL.CardFlow.CardStatements.title() },
      cardTransactionDetailsScreen: { title: LL.CardFlow.TransactionDetails.title() },
      cardStatusScreen: { title: LL.CardFlow.CardStatus.title() },
      cardShippingAddressScreen: { title: LL.CardFlow.ShippingAddress.title() },
      cardCreatePinScreen: { title: LL.CardFlow.PinScreens.CreateFlow.title() },
      cardChangePinScreen: { title: LL.CardFlow.PinScreens.ChangeFlow.title() },
      orderCardScreen: { title: LL.CardFlow.OrderPhysicalCard.title() },
      replaceCardScreen: { title: LL.CardFlow.ReplaceCard.title() },
      onboarding: { headerShown: false },
      selfCustodialBackupMethod: { title: '' },
      selfCustodialCloudBackup: { title: '' },
      selfCustodialBackupSecurityChecks: { title: '' },
      selfCustodialBackupPhrase: {
        title: LL.BackupScreen.ManualBackup.Phrase.headerTitle(),
      },
      selfCustodialViewBackupSecurityChecks: { title: '' },
      selfCustodialViewBackupPhrase: {
        title: LL.BackupScreen.ManualBackup.Phrase.headerTitle(),
      },
      selfCustodialBackupPhraseConfirm: {
        title: LL.BackupScreen.ManualBackup.Confirm.headerTitle(),
      },
      selfCustodialBackupBundleExport: { title: '' },
      selfCustodialBackupSuccess: { headerShown: false, gestureEnabled: false },
      selfCustodialModeSwitchSuccess: { headerShown: false },
      selfCustodialWalletCreation: { title: '' },
      stableBalanceSettings: { title: LL.StableBalance.settingsTitle() },
      accountMigrationStart: { headerShown: false },
      accountMigrationEntry: { headerShown: false },
      accountMigrationExplainer: { title: '' },
      accountMigrationKeepReceiving: { title: '' },
      accountMigrationMerchantTools: { title: '' },
      accountMigrationDownloadHistory: { title: '' },
      accountMigrationBalancesOverview: { headerShown: false, gestureEnabled: false },
      accountMigrationTransferringFunds: { headerShown: false, gestureEnabled: false },
      accountMigrationContactSupport: { title: '', gestureEnabled: false },
      selfCustodialRestoreMethod: { title: '' },
      selfCustodialCloudRestore: { title: '' },
      selfCustodialOperatorUnreachable: { title: '' },
    };

    Object.entries(expectations).forEach(([name, expected]) => {
      expect({ name, options: optionsFor(nav, name) }).toEqual({
        name,
        options: expected,
      });
    });
  });

  /** Sent already played on review, so the receipt replaces it in one cut; a receipt
   *  that opens on its own (pending, or the gate dropped review) slides in as usual. */
  it('cuts to the receipt with no animation only once Sent has played', async () => {
    const nav = await navigatorFor(<RootStack />);

    for (const [hasShownSuccess, animation] of [
      [true, 'none'],
      [false, 'default'],
    ] as const) {
      expect(optionsFor(nav, 'sendBitcoinCompleted', { hasShownSuccess })).toEqual({
        title: LL.SendBitcoinScreen.title(),
        headerShown: false,
        animation,
      });
    }
  });

  it('uses the unlock screen options for the unlock routes', async () => {
    const nav = await navigatorFor(<RootStack />);

    ['authenticationCheck', 'authentication', 'pin'].forEach((name) => {
      expect(registration(nav, name).options).toBe('unlock-screen-options');
    });
  });

  it('adds the close control to the card onboarding steps that offer one', async () => {
    const nav = await navigatorFor(<RootStack />);
    /** headerBackVisible hides only the native back; the navigator's own headerLeft
     *  back is cleared with a null element. */
    const noHeaderBack = { headerBackVisible: false, headerLeft: expect.any(Function) };
    for (const name of [
      'cardOnboardingWelcomeScreen',
      'cardOnboardingPersonalInfoScreen',
      'cardOnboardingPreapprovedScreen',
      'cardOnboardingDeclinedScreen',
    ]) {
      expect((optionsFor(nav, name).headerLeft as () => unknown)()).toBeNull();
    }

    expect(optionsFor(nav, 'cardOnboardingIntroducingScreen')).toEqual({
      title: LL.CardFlow.Onboarding.CardIntroducing.title(),
      headerRight: 'close-control',
    });
    expect(optionsFor(nav, 'cardOnboardingDetailsScreen')).toEqual({
      title: LL.CardFlow.Onboarding.CardDetails.title(),
      headerRight: 'close-control',
    });
    // The screen sets its own title: the free offer has none.
    expect(optionsFor(nav, 'cardOnboardingSubscribeScreen')).toEqual({
      title: '',
      headerRight: 'close-control',
    });
    // The design leaves this step untitled; it keeps the way back.
    expect(optionsFor(nav, 'cardOnboardingVerifyIdentityScreen')).toEqual({
      title: '',
      headerRight: 'close-control',
    });
    // Close only: both back controls cleared.
    expect(optionsFor(nav, 'cardOnboardingWelcomeScreen')).toEqual({
      title: '',
      ...noHeaderBack,
      headerRight: 'close-control',
    });
    expect(optionsFor(nav, 'cardOnboardingPersonalInfoScreen')).toEqual({
      title: LL.CardFlow.Onboarding.PersonalInformation.title(),
      ...noHeaderBack,
      headerRight: 'close-control',
    });
    expect(optionsFor(nav, 'cardOnboardingAcknowledgementScreen')).toEqual({
      title: '',
      headerRight: 'close-control',
    });
    // The wait has no header, so no back or close, and refuses the swipe.
    expect(optionsFor(nav, 'cardOnboardingProcessingScreen')).toEqual({
      headerShown: false,
      gestureEnabled: false,
    });
    // The outcomes replaced the wait over the Home, so their close pops back to it.
    expect(optionsFor(nav, 'cardOnboardingPreapprovedScreen')).toEqual({
      title: '',
      ...noHeaderBack,
      headerRight: 'close-control-pop',
    });
    expect(optionsFor(nav, 'cardOnboardingDeclinedScreen')).toEqual({
      title: '',
      ...noHeaderBack,
      headerRight: 'close-control-pop',
    });
    // The activation's steps sit over the Home, so their close pops back to it.
    expect(optionsFor(nav, 'cardOnboardingApprovedScreen')).toEqual({
      title: LL.CardFlow.CardStatus.title(),
      headerRight: 'close-control-pop',
    });
    expect(optionsFor(nav, 'cardActivationTopUpScreen')).toEqual({
      title: '',
      headerRight: 'close-control-pop',
    });
    // The order and wallet offers keep only their way back: skipping is how the member
    // moves on.
    expect(optionsFor(nav, 'cardActivationOrderOfferScreen')).toEqual({
      title: LL.CardFlow.CardStatus.title(),
    });
    expect(optionsFor(nav, 'cardActivationWalletOfferScreen')).toEqual({
      title: LL.CardFlow.CardStatus.title(),
    });
  });

  it('hides the header right control on the restore phrase screen', async () => {
    const nav = await navigatorFor(<RootStack />);
    const options = optionsFor(nav, 'selfCustodialRestorePhrase');

    expect(options.title).toBe(LL.RestoreScreen.phraseTitle());
    expect((options.headerRight as () => unknown)()).toBeNull();
  });

  describe('login title', () => {
    it('prefers the title passed in params', async () => {
      const nav = await navigatorFor(<RootStack />);

      expect(optionsFor(nav, 'login', { title: 'Custom', type: 'Login' })).toEqual({
        title: 'Custom',
      });
    });

    it('falls back to the login copy for a login', async () => {
      const nav = await navigatorFor(<RootStack />);

      expect(optionsFor(nav, 'login', { type: 'Login' })).toEqual({
        title: LL.GetStartedScreen.login(),
      });
    });

    it('falls back to the create account copy for anything else', async () => {
      const nav = await navigatorFor(<RootStack />);

      expect(optionsFor(nav, 'login', { type: 'CreateAccount' })).toEqual({
        title: LL.GetStartedScreen.createAccount(),
      });
    });
  });

  describe('login method code title', () => {
    it('names the email or the phone number the code adds', async () => {
      const nav = await navigatorFor(<RootStack />);

      expect(optionsFor(nav, 'loginMethodCode', { addition: 'email', email: 'a@b.com' })).toEqual({
        title: LL.LoginMethodCode.addEmailTitle(),
      });
      expect(
        optionsFor(nav, 'loginMethodCode', { addition: 'phone', phone: '+1', smsCode: '000000' }),
      ).toEqual({
        title: LL.LoginMethodCode.addPhoneTitle(),
      });
    });
  });

  describe('email registration title', () => {
    it('uses the onboarding button copy when reached from onboarding', async () => {
      const nav = await navigatorFor(<RootStack />);

      expect(optionsFor(nav, 'emailRegistrationInitiate', { onboarding: true })).toEqual({
        title: LL.OnboardingScreen.emailBenefits.primaryButton(),
      });
    });

    it("uses the screen's own title otherwise, including without params", async () => {
      const nav = await navigatorFor(<RootStack />);

      expect(optionsFor(nav, 'emailRegistrationInitiate', { onboarding: false })).toEqual({
        title: LL.EmailRegistrationInitiateScreen.title(),
      });
      expect(optionsFor(nav, 'emailRegistrationInitiate')).toEqual({
        title: LL.EmailRegistrationInitiateScreen.title(),
      });
    });
  });

  it('titles the selection screen from its params', async () => {
    const nav = await navigatorFor(<RootStack />);

    expect(optionsFor(nav, 'selectionScreen', { title: 'Pick one' })).toEqual({
      title: 'Pick one',
    });
  });

  describe('choose experience header', () => {
    it('keeps the default back control for the settings entry, which carries no onward step', async () => {
      const nav = await navigatorFor(<RootStack />);
      const screenOptions = nav.props.screenOptions as Options;

      const options = optionsFor(nav, 'selfCustodialChooseExperience', {
        entry: 'settings',
      });

      expect(options).toMatchObject({ title: '', gestureEnabled: false });
      expect(options.headerLeft).toBe(screenOptions.headerLeft);
    });

    it('keeps the default back control when continuing to the terms', async () => {
      const nav = await navigatorFor(<RootStack />);

      const options = optionsFor(nav, 'selfCustodialChooseExperience', {
        onContinue: { route: ChooseExperienceContinueRoute.AcceptTerms },
      });

      expect(options.headerLeft?.config).toBeUndefined();
      expect(options.gestureEnabled).toBe(false);
    });

    it('suppresses the back control when continuing anywhere else', async () => {
      const nav = await navigatorFor(<RootStack />);

      const options = optionsFor(nav, 'selfCustodialChooseExperience', {
        onContinue: {
          route: ChooseExperienceContinueRoute.BackupSuccess,
          accountId: 'a',
        },
      });

      expect(options.headerLeft?.config).toEqual({ canGoBack: false });
      expect(options).toMatchObject({ title: '', gestureEnabled: false });
    });
  });

  describe('send destination scan button', () => {
    it("renders a scan icon in the header's no-glass right slot", async () => {
      const nav = await navigatorFor(<RootStack />);
      const options = optionsFor(nav, 'sendBitcoinDestination');

      expect(options.title).toBe(LL.SendBitcoinScreen.destinationScreenTitle());
      expect(options.noGlassMarker).toBe('no-glass');

      await render((options.headerRight as () => React.ReactElement)());

      expect(screen.getByTestId('scan-icon').props.fill).toBe(mockColors.textOnBackground);
    });

    it('asks the destination screen to scan by stamping the current time into its params', async () => {
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1234);
      const nav = await navigatorFor(<RootStack />);
      const options = optionsFor(nav, 'sendBitcoinDestination');
      await render((options.headerRight as () => React.ReactElement)());

      await fireEvent.press(screen.getByTestId('scan-icon'));

      expect(mockSetParams).toHaveBeenCalledWith({ scanPressed: 1234 });
      nowSpy.mockRestore();
    });
  });

  describe('offline-gated screens', () => {
    const gated: [string, string][] = [
      ['scanningQRCode', 'ScanningQRCodeScreen'],
      ['sendBitcoinDestination', 'SendBitcoinDestinationScreen'],
      ['sendBitcoinDetails', 'SendBitcoinDetailsScreen'],
      ['sendBitcoinConfirmation', 'SendBitcoinConfirmationScreen'],
      ['merchantSelection', 'MerchantSelectionScreen'],
      ['conversionDetails', 'ConversionDetailsScreen'],
      ['conversionConfirmation', 'ConversionConfirmationScreen'],
      ['unclaimedDepositsScreen', 'UnclaimedDepositsScreen'],
    ];

    it.each(gated)('wraps %s in the offline gate and forwards its props', async (route, inner) => {
      const nav = await navigatorFor(<RootStack />);
      const Component = registration(nav, route).component;

      await render(<Component marker={route} />);

      expect(screen.getByTestId('offline-gate')).toHaveTextContent(inner);
      expect(screen.queryByTestId('wind-down-receive-gate')).toBeNull();
      expect(mockScreenProps[inner]).toEqual({ marker: route });
    });

    it("names each gate after the screen's displayName, else its function name, else Screen", async () => {
      const nav = await navigatorFor(<RootStack />);
      const displayNameOf = (route: string) =>
        (registration(nav, route).component as { displayName?: string }).displayName;

      expect(displayNameOf('scanningQRCode')).toBe('OfflineGated(ScanQR)');
      expect(displayNameOf('sendBitcoinDestination')).toBe('OfflineGated(Stub)');
      expect(displayNameOf('unclaimedDepositsScreen')).toBe('OfflineGated(Screen)');
    });

    /** The arrow stays outside the gate, so the offline notice standing in for the screen
     *  keeps it. */
    it('draws the back arrow over the send amount step, outside its offline gate', async () => {
      const nav = await navigatorFor(<RootStack />);
      const Component = registration(nav, 'sendBitcoinDetails').component;

      await render(<Component />);

      const overlay = screen.getByTestId('header-back-overlay');
      expect(within(overlay).getByTestId('offline-gate')).toHaveTextContent(
        'SendBitcoinDetailsScreen',
      );
    });

    it('puts receive behind both the wind-down gate and the offline gate', async () => {
      const nav = await navigatorFor(<RootStack />);
      const Component = registration(nav, 'receiveBitcoin').component;

      await render(<Component />);

      const windDown = screen.getByTestId('wind-down-receive-gate');
      expect(windDown).toHaveTextContent('ReceiveScreen');
      expect(screen.getByTestId('offline-gate')).toHaveTextContent('ReceiveScreen');
      expect(mockScreenProps.ReceiveScreen).toEqual({});
    });

    it('puts redeem detail behind both gates and forwards its props', async () => {
      const nav = await navigatorFor(<RootStack />);
      const Component = registration(nav, 'redeemBitcoinDetail').component;

      await render(<Component marker="redeem" />);

      expect(screen.getByTestId('wind-down-receive-gate')).toHaveTextContent(
        'RedeemBitcoinDetailScreen',
      );
      expect(screen.getByTestId('offline-gate')).toHaveTextContent('RedeemBitcoinDetailScreen');
      expect(mockScreenProps.RedeemBitcoinDetailScreen).toEqual({ marker: 'redeem' });
    });
  });

  it('mounts the nested navigators as screens', async () => {
    const nav = await navigatorFor(<RootStack />);

    expect(registration(nav, 'Primary').component).toBe(PrimaryNavigator);
    expect(registration(nav, 'phoneFlow').component).toBe(PhoneLoginNavigator);
    expect(registration(nav, 'onboarding').component).toBe(OnboardingNavigator);
  });
});

describe('OnboardingNavigator', () => {
  it('uses the shared header options without a navigator-wide back control', async () => {
    const nav = await navigatorFor(<OnboardingNavigator />);

    expect(nav.props.screenOptions).toEqual(sharedHeaderOptions);
    const title = (nav.props.screenOptions as { headerTitle: HeaderTitleRenderer }).headerTitle;
    // The library's own title (placement, font, tint kept), with only the ceiling added.
    const titleElement = title({ children: 'Welcome', tintColor: '#000001' });
    expect(titleElement.type).toBe(HeaderTitle);
    expect(titleElement.props).toEqual({
      children: 'Welcome',
      tintColor: '#000001',
      maxFontSizeMultiplier: MAX_FONT_SIZE_MULTIPLIER,
      style: { fontFamily: fonts.bold, fontSize: 20 },
    });
    expect(nav.screens.map((s) => s.name)).toEqual([
      'welcomeLevel1',
      'emailBenefits',
      'lightningBenefits',
      'supportScreen',
    ]);
  });

  it('never lets the first welcome screen go back', async () => {
    const nav = await navigatorFor(<OnboardingNavigator />);
    const options = optionsFor(nav, 'welcomeLevel1');

    expect(options.title).toBe(LL.OnboardingScreen.welcomeLevel1.mainTitle());
    expect(options.headerLeft?.config).toEqual({ canGoBack: false });
  });

  it('titles the email benefits screen', async () => {
    const nav = await navigatorFor(<OnboardingNavigator />);

    expect(optionsFor(nav, 'emailBenefits')).toEqual({
      title: LL.OnboardingScreen.emailBenefits.mainTitle(),
    });
  });

  it.each([
    ['lightningBenefits', LL.OnboardingScreen.lightningBenefits.mainTitle()],
    ['supportScreen', LL.OnboardingScreen.supportScreen.mainTitle()],
  ])('lets %s go back only as its params say', async (route, title) => {
    const nav = await navigatorFor(<OnboardingNavigator />);

    const allowed = optionsFor(nav, route, { canGoBack: true });
    const refused = optionsFor(nav, route, { canGoBack: false });
    const unspecified = optionsFor(nav, route);

    expect(allowed.title).toBe(title);
    expect(allowed.headerLeft?.config).toEqual({ canGoBack: true });
    expect(refused.headerLeft?.config).toEqual({ canGoBack: false });
    expect(unspecified.headerLeft?.config).toEqual({ canGoBack: undefined });
  });
});

describe('ContactNavigator', () => {
  it('starts at people home with the shared header options', async () => {
    const nav = await navigatorFor(<ContactNavigator />);
    const screenOptions = nav.props.screenOptions as Options;

    expect(nav.props.initialRouteName).toBe('peopleHome');
    expect(screenOptions).toMatchObject(sharedHeaderOptions);
    expect(screenOptions.headerLeft?.config).toBeUndefined();
  });

  it('titles the people screens', async () => {
    const nav = await navigatorFor(<ContactNavigator />);

    expect(optionsFor(nav, 'peopleHome')).toEqual({
      title: LL.PeopleScreen.title(),
      headerShown: false,
    });
    expect(optionsFor(nav, 'contactDetail')).toEqual({ title: '' });
    expect(optionsFor(nav, 'allContacts')).toEqual({
      title: LL.PeopleScreen.allContacts(),
    });
    expect(optionsFor(nav, 'circlesDashboard')).toEqual({ title: LL.Circles.title() });
  });
});

describe('PhoneLoginNavigator', () => {
  it('uses the shared header options with the default back control', async () => {
    const nav = await navigatorFor(<PhoneLoginNavigator />);
    const screenOptions = nav.props.screenOptions as Options;

    expect(screenOptions).toMatchObject(sharedHeaderOptions);
    expect(screenOptions.headerLeft?.config).toBeUndefined();
    expect(nav.screens.map((s) => s.name)).toEqual([
      'phoneLoginInitiate',
      'phoneLoginValidate',
      'telegramLoginValidate',
    ]);
  });

  it('titles the initiate screen from its params', async () => {
    const nav = await navigatorFor(<PhoneLoginNavigator />);

    expect(optionsFor(nav, 'phoneLoginInitiate', { title: 'Log in' })).toEqual({
      title: 'Log in',
    });
  });

  it('titles the validation screen by login type', async () => {
    const nav = await navigatorFor(<PhoneLoginNavigator />);

    expect(optionsFor(nav, 'phoneLoginValidate', { type: 'CreateAccount' })).toEqual({
      title: LL.PhoneLoginInitiateScreen.title(),
    });
    expect(optionsFor(nav, 'phoneLoginValidate', { type: 'Login' })).toEqual({
      title: LL.common.phoneNumber(),
    });
  });

  it('titles the telegram screen', async () => {
    const nav = await navigatorFor(<PhoneLoginNavigator />);

    expect(optionsFor(nav, 'telegramLoginValidate')).toEqual({
      title: LL.PhoneLoginInitiateScreen.telegram(),
    });
  });
});

describe('PrimaryNavigator', () => {
  it('resumes a completed migration on every render', async () => {
    await navigatorFor(<PrimaryNavigator />);

    expect(mockResumeCompletedMigration).toHaveBeenCalled();
  });

  it('shows the migration gate instead of the tabs while the blocker is up', async () => {
    mockBlockerVisible = true;
    mockLastNavigator = undefined;

    await render(<PrimaryNavigator />);

    expect(screen.getByText('MigrationGate')).toBeTruthy();
    expect(mockLastNavigator).toBeUndefined();
    expect(mockResumeCompletedMigration).toHaveBeenCalled();
  });

  it('starts on Home with a tab bar padded for the bottom inset', async () => {
    const nav = await navigatorFor(<PrimaryNavigator />);

    expect(nav.props.initialRouteName).toBe('Home');
    expect(nav.props.screenOptions).toEqual({
      tabBarActiveTintColor: mockColors.accent,
      tabBarInactiveTintColor: mockColors.textMuted,
      tabBarStyle: [
        {
          paddingTop: 4,
          backgroundColor: mockColors.backgroundDefault,
          borderTopColor: mockColors.neutral,
        },
        { height: 94, paddingBottom: 34 },
      ],
      tabBarLabel: expect.any(Function),
      tabBarHideOnKeyboard: true,
    });
    expect(nav.screens.map((s) => s.name)).toEqual(['Home', 'People', 'Map', 'Earn']);
    expect(registration(nav, 'People').component).toBe(ContactNavigator);
  });

  it('draws each tab label on one line in the tint, capped at the text-size ceiling', async () => {
    const nav = await navigatorFor(<PrimaryNavigator />);
    const label = (nav.props.screenOptions as { tabBarLabel: TabBarLabel }).tabBarLabel;

    await render(label({ color: '#123456', children: 'People' }));

    const text = screen.getByText('People');
    expect(text.props.maxFontSizeMultiplier).toBe(MAX_FONT_SIZE_MULTIPLIER);
    expect(text.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(text.props.style)).toEqual({
      paddingBottom: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      width: '100%',
      textAlign: 'center',
      color: '#123456',
    });
  });

  it.each([
    ['Home', LL.HomeScreen.title()],
    ['People', LL.PeopleScreen.title()],
    ['Map', LL.MapScreen.title()],
    ['Earn', LL.EarnScreen.title()],
  ])('labels the %s tab for accessibility and tests', async (route, title) => {
    const nav = await navigatorFor(<PrimaryNavigator />);

    expect(optionsFor(nav, route)).toMatchObject({
      title,
      headerShown: false,
      tabBarAccessibilityLabel: title,
      tabBarButtonTestID: title,
    });
  });

  it('draws the Home icon in the tab colour', async () => {
    const nav = await navigatorFor(<PrimaryNavigator />);
    const icon = optionsFor(nav, 'Home').tabBarIcon as (p: object) => React.ReactElement;

    await render(icon({ color: '#123456', focused: true }));

    const home = screen.getByTestId('Home');
    expect(home.props.fill).toBe('#123456');
    expect(home.props.color).toBe('#123456');
    // The tab button reads its own label; the icon adds no second one.
    expect(home.props.accessibilityLabel).toBeUndefined();
  });

  it('hands the People icon both the colour and the focus state', async () => {
    const nav = await navigatorFor(<PrimaryNavigator />);
    const icon = optionsFor(nav, 'People').tabBarIcon as (p: object) => React.ReactElement;

    await render(icon({ color: '#abcdef', focused: true }));

    expect(screen.getByText('PeopleTabIcon')).toBeTruthy();
    expect(mockScreenProps.PeopleTabIcon).toEqual({ color: '#abcdef', focused: true });
  });

  it('draws the Map and Earn icons in the tab colour', async () => {
    const nav = await navigatorFor(<PrimaryNavigator />);
    const mapIcon = optionsFor(nav, 'Map').tabBarIcon as (p: object) => React.ReactElement;
    const earnIcon = optionsFor(nav, 'Earn').tabBarIcon as (p: object) => React.ReactElement;

    await render(
      <View>
        {mapIcon({ color: '#111111' })}
        {earnIcon({ color: '#222222' })}
      </View>,
    );

    expect(screen.getByTestId('map-icon').props.color).toBe('#111111');
    const earn = screen.getByTestId('Earn');
    expect(earn.props.color).toBe('#222222');
    expect(earn.props.accessibilityLabel).toBeUndefined();
  });
});

/** Route name, the module the screen comes from, and the export the route must mount. */
type Wiring = [route: string, modulePath: string, exportName: string];

/** Every route this module registers, so a swapped `component=` on any of them fails. */
describe('route wiring', () => {
  const rootWiring: Wiring[] = [
    ['getStarted', '@app/screens/get-started-screen', 'GetStartedScreen'],
    ['accountTypeSelection', '@app/screens/account-type-selection', 'AccountTypeSelectionScreen'],
    ['unsupportedRegion', '@app/screens/unsupported-region-screen', 'UnsupportedRegionScreen'],
    ['authenticationCheck', '@app/screens/authentication-screen', 'AuthenticationCheckScreen'],
    ['authentication', '@app/screens/authentication-screen', 'AuthenticationScreen'],
    ['login', '@app/screens/authentication-screen', 'LoginMethodScreen'],
    ['pin', '@app/screens/authentication-screen/pin-screen', 'PinScreen'],
    [
      'sendBitcoinCompleted',
      '@app/screens/send-bitcoin-screen/send-bitcoin-completed-screen',
      'default',
    ],
    [
      'sendBitcoinPending',
      '@app/screens/send-bitcoin-screen/send-bitcoin-pending-screen',
      'default',
    ],
    [
      'setLightningAddress',
      '@app/screens/lightning-address-screen/set-lightning-address-screen',
      'SetLightningAddressScreen',
    ],
    [
      'redeemBitcoinResult',
      '@app/screens/redeem-lnurl-withdrawal-screen/redeem-bitcoin-result-screen',
      'default',
    ],
    ['conversionSuccess', '@app/screens/conversion-flow', 'ConversionSuccessScreen'],
    ['earnsSection', '@app/screens/earns-screen', 'EarnSection'],
    ['earnsQuiz', '@app/screens/earns-screen', 'EarnQuiz'],
    ['settings', '@app/screens/settings-screen', 'SettingsScreen'],
    ['addressScreen', '@app/screens/blink-address-screen', 'BlinkAddressScreen'],
    ['defaultWallet', '@app/screens/settings-screen/default-wallet', 'DefaultWalletScreen'],
    ['theme', '@app/screens/settings-screen/theme-screen', 'ThemeScreen'],
    ['language', '@app/screens/settings-screen/language-screen', 'LanguageScreen'],
    ['currency', '@app/screens/settings-screen/display-currency-screen', 'DisplayCurrencyScreen'],
    ['security', '@app/screens/settings-screen/security-screen', 'SecurityScreen'],
    ['sectionCompleted', '@app/screens/earns-screen/section-completed', 'SectionCompleted'],
    [
      'phoneRegistrationInitiate',
      '@app/screens/phone-auth-screen/phone-registration-input',
      'PhoneRegistrationInitiateScreen',
    ],
    [
      'phoneRegistrationValidate',
      '@app/screens/phone-auth-screen/phone-registration-validation',
      'PhoneRegistrationValidateScreen',
    ],
    ['transactionDetail', '@app/screens/transaction-detail-screen', 'TransactionDetailScreen'],
    [
      'transactionHistory',
      '@app/screens/transaction-history/transaction-history-screen',
      'TransactionHistoryScreen',
    ],
    ['priceHistory', '@app/screens/price/price-history-screen', 'PriceHistoryScreen'],
    ['accountScreen', '@app/screens/settings-screen/account', 'AccountScreen'],
    ['profileScreen', '@app/screens/settings-screen/account', 'SwitchAccount'],
    [
      'notificationSettingsScreen',
      '@app/screens/settings-screen/notifications-screen',
      'NotificationSettingsScreen',
    ],
    ['apiScreen', '@app/screens/settings-screen/api-screen', 'ApiScreen'],
    [
      'apiKeyCreateScreen',
      '@app/screens/settings-screen/api/api-key-create-screen',
      'ApiKeyCreateScreen',
    ],
    [
      'transactionLimitsScreen',
      '@app/screens/settings-screen/transaction-limits-screen',
      'TransactionLimitsScreen',
    ],
    ['feeRatesScreen', '@app/screens/settings-screen/fee-rates-screen', 'FeeRatesScreen'],
    ['acceptTermsAndConditions', '@app/screens/accept-t-and-c', 'AcceptTermsAndConditionsScreen'],
    [
      'emailRegistrationInitiate',
      '@app/screens/email-registration-screen',
      'EmailRegistrationInitiateScreen',
    ],
    [
      'emailRegistrationValidate',
      '@app/screens/email-registration-screen',
      'EmailRegistrationValidateScreen',
    ],
    ['emailLoginInitiate', '@app/screens/email-login-screen', 'EmailLoginInitiateScreen'],
    ['emailLoginValidate', '@app/screens/email-login-screen', 'EmailLoginValidateScreen'],
    ['totpRegistrationIntro', '@app/screens/totp-screen', 'AuthenticatorIntroScreen'],
    ['totpRegistrationApps', '@app/screens/totp-screen', 'AuthenticatorAppsScreen'],
    ['totpRegistrationInitiate', '@app/screens/totp-screen', 'TotpRegistrationInitiateScreen'],
    ['totpRegistrationValidate', '@app/screens/totp-screen', 'TotpRegistrationValidateScreen'],
    ['totpRegistrationBackup', '@app/screens/totp-screen', 'SetupKeyBackupScreen'],
    ['totpRegistrationDone', '@app/screens/totp-screen', 'AuthenticatorProtectedScreen'],
    ['totpLoginValidate', '@app/screens/totp-screen', 'TotpLoginValidateScreen'],
    ['totpDeleteValidate', '@app/screens/totp-screen', 'TotpDeleteValidateScreen'],
    ['loginMethodCode', '@app/screens/totp-screen', 'LoginMethodCodeScreen'],
    ['twoFactorSetup', '@app/screens/two-factor-enforcement', 'TwoFactorSetupScreen'],
    ['twoFactorNonCustodial', '@app/screens/two-factor-enforcement', 'TwoFactorNonCustodialScreen'],
    ['webView', '@app/screens/webview/webview', 'WebViewScreen'],
    ['fullOnboardingFlow', '@app/screens/full-onboarding-flow', 'FullOnboardingFlowScreen'],
    [
      'notificationHistory',
      '@app/screens/notification-history-screen/notification-history-screen',
      'NotificationHistoryScreen',
    ],
    [
      'cardDashboardScreen',
      '@app/screens/card-screen/card-dashboard-screen',
      'CardDashboardScreen',
    ],
    [
      'cardFeeScheduleScreen',
      '@app/screens/card-screen/card-fee-schedule-screen',
      'CardFeeScheduleScreen',
    ],
    ['cardDetailsScreen', '@app/screens/card-screen', 'CardDetailsScreen'],
    ['cardLimitsScreen', '@app/screens/card-screen', 'CardLimitsScreen'],
    ['cardAddToMobileWalletScreen', '@app/screens/card-screen', 'CardAddToMobileWalletScreen'],
    ['cardPersonalDetailsScreen', '@app/screens/card-screen', 'CardPersonalDetailsScreen'],
    ['cardSettingsScreen', '@app/screens/card-screen', 'CardSettingsScreen'],
    ['cardStatementsScreen', '@app/screens/card-screen', 'CardStatementsScreen'],
    ['cardTransactionDetailsScreen', '@app/screens/card-screen', 'CardTransactionDetailsScreen'],
    ['cardStatusScreen', '@app/screens/card-screen', 'CardStatusScreen'],
    ['cardShippingAddressScreen', '@app/screens/card-screen', 'CardShippingAddressScreen'],
    ['cardCreatePinScreen', '@app/screens/card-screen', 'CardCreatePinScreen'],
    ['cardChangePinScreen', '@app/screens/card-screen', 'CardChangePinScreen'],
    ['orderCardScreen', '@app/screens/card-screen', 'OrderCardScreen'],
    ['replaceCardScreen', '@app/screens/card-screen', 'ReplaceCardScreen'],
    ['selectionScreen', '@app/screens/settings-screen/selection-screen', 'SelectionScreen'],
    [
      'cardOnboardingIntroducingScreen',
      '@app/screens/card-screen/onboarding',
      'CardIntroducingScreen',
    ],
    ['cardOnboardingDetailsScreen', '@app/screens/card-screen/onboarding', 'CardDetailsScreen'],
    [
      'cardOnboardingVerifyIdentityScreen',
      '@app/screens/card-screen/onboarding',
      'CardVerifyIdentityScreen',
    ],
    ['cardOnboardingWelcomeScreen', '@app/screens/card-screen/onboarding', 'WelcomeOnboardScreen'],
    [
      'cardOnboardingSubscribeScreen',
      '@app/screens/card-screen/onboarding',
      'CardSubscriptionScreen',
    ],
    [
      'cardOnboardingPersonalInfoScreen',
      '@app/screens/card-screen/onboarding',
      'CardPersonalInformationScreen',
    ],
    [
      'cardOnboardingAcknowledgementScreen',
      '@app/screens/card-screen/onboarding',
      'CardAcknowledgementScreen',
    ],
    [
      'cardOnboardingProcessingScreen',
      '@app/screens/card-screen/onboarding',
      'CardProcessingScreen',
    ],
    [
      'cardOnboardingPreapprovedScreen',
      '@app/screens/card-screen/onboarding',
      'CardPreapprovedScreen',
    ],
    ['cardOnboardingDeclinedScreen', '@app/screens/card-screen/onboarding', 'CardDeclinedScreen'],
    ['cardOnboardingApprovedScreen', '@app/screens/card-screen/onboarding', 'CardApprovedScreen'],
    ['cardActivationOrderOfferScreen', '@app/screens/card-screen', 'CardOrderOfferScreen'],
    ['cardActivationWalletOfferScreen', '@app/screens/card-screen', 'CardWalletOfferScreen'],
    ['cardActivationTopUpScreen', '@app/screens/card-screen', 'CardTopUpScreen'],
    [
      'cardOnboardingWelcomeInvestScreen',
      '@app/screens/card-screen/onboarding',
      'WelcomeInvestScreen',
    ],
    [
      'cardOnboardingCompanyValuationScreen',
      '@app/screens/card-screen/onboarding',
      'CompanyValuationScreen',
    ],
    [
      'cardOnboardingSelectInvestScreen',
      '@app/screens/card-screen/onboarding',
      'SelectInvestScreen',
    ],
    ['cardOnboardingTermSheetScreen', '@app/screens/card-screen/onboarding', 'TermSheetScreen'],
    [
      'cardOnboardingTransferInvestScreen',
      '@app/screens/card-screen/onboarding',
      'TransferInvestScreen',
    ],
    [
      'cardOnboardingInsufficientBalanceScreen',
      '@app/screens/card-screen/onboarding',
      'InsufficientBalanceScreen',
    ],
    [
      'cardOnboardingDepositPendingScreen',
      '@app/screens/card-screen/onboarding',
      'DepositPendingScreen',
    ],
    ['selfCustodialBackupMethod', '@app/screens/self-custodial/onboarding', 'BackupMethodScreen'],
    ['selfCustodialCloudBackup', '@app/screens/self-custodial/onboarding', 'CloudBackupScreen'],
    [
      'selfCustodialBackupSecurityChecks',
      '@app/screens/self-custodial/onboarding',
      'BackupSecurityChecksScreen',
    ],
    ['selfCustodialBackupPhrase', '@app/screens/self-custodial/onboarding', 'BackupPhraseScreen'],
    [
      'selfCustodialViewBackupSecurityChecks',
      '@app/screens/self-custodial/onboarding',
      'ViewBackupSecurityChecksScreen',
    ],
    [
      'selfCustodialViewBackupPhrase',
      '@app/screens/self-custodial/onboarding',
      'ViewBackupPhraseScreen',
    ],
    [
      'selfCustodialBackupPhraseConfirm',
      '@app/screens/self-custodial/onboarding',
      'BackupPhraseConfirmScreen',
    ],
    [
      'selfCustodialBackupBundleExport',
      '@app/screens/self-custodial/onboarding',
      'BundleExportScreen',
    ],
    ['selfCustodialBackupSuccess', '@app/screens/self-custodial/onboarding', 'BackupSuccessScreen'],
    [
      'selfCustodialChooseExperience',
      '@app/screens/self-custodial/onboarding',
      'ChooseExperienceScreen',
    ],
    [
      'selfCustodialModeSwitchSuccess',
      '@app/screens/self-custodial/mode-switch-success-screen',
      'ModeSwitchSuccessScreen',
    ],
    [
      'selfCustodialWalletCreation',
      '@app/screens/self-custodial/onboarding',
      'WalletCreationScreen',
    ],
    [
      'stableBalanceSettings',
      '@app/screens/stable-balance-settings-screen',
      'StableBalanceSettingsScreen',
    ],
    ['accountMigrationStart', '@app/screens/account-migration', 'MigrationGate'],
    ['accountMigrationEntry', '@app/screens/account-migration', 'MigrationEntryScreen'],
    ['accountMigrationExplainer', '@app/screens/account-migration', 'MigrationExplainerScreen'],
    [
      'accountMigrationKeepReceiving',
      '@app/screens/account-migration',
      'MigrationKeepReceivingScreen',
    ],
    [
      'accountMigrationMerchantTools',
      '@app/screens/account-migration',
      'MigrationMerchantToolsScreen',
    ],
    [
      'accountMigrationDownloadHistory',
      '@app/screens/account-migration',
      'MigrationDownloadHistoryScreen',
    ],
    [
      'accountMigrationBalancesOverview',
      '@app/screens/account-migration',
      'MigrationBalancesOverviewScreen',
    ],
    [
      'accountMigrationTransferringFunds',
      '@app/screens/account-migration',
      'MigrationTransferringFundsScreen',
    ],
    [
      'accountMigrationContactSupport',
      '@app/screens/account-migration',
      'MigrationContactSupportScreen',
    ],
    [
      'selfCustodialRestoreMethod',
      '@app/screens/self-custodial/onboarding/restore',
      'RestoreMethodScreen',
    ],
    [
      'selfCustodialRestorePhrase',
      '@app/screens/self-custodial/onboarding/restore',
      'RestorePhraseScreen',
    ],
    [
      'selfCustodialCloudRestore',
      '@app/screens/self-custodial/onboarding/restore',
      'CloudRestoreScreen',
    ],
    [
      'selfCustodialOperatorUnreachable',
      '@app/screens/self-custodial/onboarding/restore',
      'OperatorUnreachableScreen',
    ],
  ];
  /** Routes whose component is a wrapper or nested navigator, checked in their own tests. */
  const rootWrapped = [
    'Primary',
    'phoneFlow',
    'onboarding',
    'developerScreen',
    'scanningQRCode',
    'sendBitcoinDestination',
    'sendBitcoinDetails',
    'merchantSelection',
    'sendBitcoinConfirmation',
    'receiveBitcoin',
    'redeemBitcoinDetail',
    'conversionDetails',
    'conversionConfirmation',
    'unclaimedDepositsScreen',
  ];
  const onboardingWiring: Wiring[] = [
    ['welcomeLevel1', '@app/screens/onboarding-screen', 'WelcomeLevel1Screen'],
    ['emailBenefits', '@app/screens/onboarding-screen', 'EmailBenefitsScreen'],
    ['lightningBenefits', '@app/screens/onboarding-screen', 'LightningBenefitsScreen'],
    ['supportScreen', '@app/screens/onboarding-screen', 'SupportOnboardingScreen'],
  ];
  const contactWiring: Wiring[] = [
    ['peopleHome', '@app/screens/people-screen', 'PeopleScreen'],
    ['contactDetail', '@app/screens/people-screen', 'ContactsDetailScreen'],
    ['allContacts', '@app/screens/people-screen/contacts/all-contacts', 'AllContactsScreen'],
    [
      'circlesDashboard',
      '@app/screens/people-screen/circles/circles-dashboard-screen',
      'CirclesDashboardScreen',
    ],
  ];
  const phoneLoginWiring: Wiring[] = [
    ['phoneLoginInitiate', '@app/screens/phone-auth-screen', 'PhoneLoginInitiateScreen'],
    ['phoneLoginValidate', '@app/screens/phone-auth-screen', 'PhoneLoginValidationScreen'],
    [
      'telegramLoginValidate',
      '@app/screens/telegram-login-screen/telegram-login-validate',
      'TelegramLoginScreen',
    ],
  ];
  const primaryWiring: Wiring[] = [
    ['Home', '@app/screens/home-screen', 'HomeScreen'],
    ['Map', '@app/screens/map-screen/map-screen', 'MapScreen'],
    ['Earn', '@app/screens/earns-map-screen', 'EarnMapScreen'],
  ];

  const expectWired = (nav: RecordedNavigator, [route, modulePath, exportName]: Wiring) => {
    const expected = jest.requireMock<Record<string, unknown>>(modulePath)[exportName];
    expect(expected).toBeDefined();
    expect(registration(nav, route).component).toBe(expected);
  };

  describe('RootStack', () => {
    it.each(rootWiring)('mounts %s from %s (%s)', async (...wiring) => {
      expectWired(await navigatorFor(<RootStack />), wiring);
    });

    it('leaves no RootStack route out of the wiring checks', async () => {
      const nav = await navigatorFor(<RootStack />);
      const covered = [...rootWiring.map(([route]) => route), ...rootWrapped];

      expect([...nav.screens.map((s) => s.name)].sort()).toEqual([...covered].sort());
    });

    it('mounts the card-screen details on cardDetailsScreen and the onboarding details on cardOnboardingDetailsScreen', async () => {
      const nav = await navigatorFor(<RootStack />);
      const cardScreen = jest.requireMock('@app/screens/card-screen').CardDetailsScreen;
      const onboarding = jest.requireMock('@app/screens/card-screen/onboarding').CardDetailsScreen;

      expect(cardScreen).not.toBe(onboarding);
      expect(registration(nav, 'cardDetailsScreen').component).toBe(cardScreen);
      expect(registration(nav, 'cardOnboardingDetailsScreen').component).toBe(onboarding);
    });
  });

  describe('OnboardingNavigator', () => {
    it.each(onboardingWiring)('mounts %s from %s (%s)', async (...wiring) => {
      expectWired(await navigatorFor(<OnboardingNavigator />), wiring);
    });

    it('leaves no onboarding route out of the wiring checks', async () => {
      const nav = await navigatorFor(<OnboardingNavigator />);

      expect(nav.screens.map((s) => s.name)).toEqual(onboardingWiring.map(([r]) => r));
    });
  });

  describe('ContactNavigator', () => {
    it.each(contactWiring)('mounts %s from %s (%s)', async (...wiring) => {
      expectWired(await navigatorFor(<ContactNavigator />), wiring);
    });

    it('leaves no contact route out of the wiring checks', async () => {
      const nav = await navigatorFor(<ContactNavigator />);

      expect(nav.screens.map((s) => s.name)).toEqual(contactWiring.map(([r]) => r));
    });
  });

  describe('PhoneLoginNavigator', () => {
    it.each(phoneLoginWiring)('mounts %s from %s (%s)', async (...wiring) => {
      expectWired(await navigatorFor(<PhoneLoginNavigator />), wiring);
    });

    it('leaves no phone login route out of the wiring checks', async () => {
      const nav = await navigatorFor(<PhoneLoginNavigator />);

      expect(nav.screens.map((s) => s.name)).toEqual(phoneLoginWiring.map(([r]) => r));
    });
  });

  describe('PrimaryNavigator', () => {
    it.each(primaryWiring)('mounts the %s tab from %s (%s)', async (...wiring) => {
      expectWired(await navigatorFor(<PrimaryNavigator />), wiring);
    });

    it('renders the mounted Home screen stub', async () => {
      const nav = await navigatorFor(<PrimaryNavigator />);
      const Home = registration(nav, 'Home').component;

      await render(<Home />);

      expect(screen.getByText('HomeScreen')).toBeTruthy();
    });
  });
});

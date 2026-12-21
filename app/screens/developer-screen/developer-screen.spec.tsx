import { BLINK_INSTANCES, SPARK_EXPLORER_TX_URL } from '@app/config';
import { DeveloperScreen } from '@app/screens/developer-screen/developer-screen';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert, DevSettings, Linking, Share } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { Pressable } = jest.requireActual('react-native');
  const colors: Record<string, string> = {
    textDisabled: '#999',
    surfaceInteractive: '#f5f5f5',
    backgroundDefault: '#fff',
  };
  return {
    makeStyles:
      (
        fn: (
          theme: { colors: Record<string, string> },
          params: Record<string, unknown>,
        ) => Record<string, object>,
      ) =>
      (params: Record<string, unknown> = {}) =>
        fn({ colors }, params),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      ReactActual.createElement('Text', props, children),
    Button: ({
      title,
      onPress,
      disabled,
      testID,
      buttonStyle,
    }: {
      title: string;
      onPress: () => void;
      disabled?: boolean;
      testID?: string;
      buttonStyle?: object;
    }) =>
      ReactActual.createElement(Pressable, {
        testID: testID ?? title,
        accessibilityLabel: title,
        accessibilityState: { disabled: Boolean(disabled) },
        style: buttonStyle,
        onPress: disabled ? undefined : onPress,
      }),
  };
});

// BlinkInput reduced to a bare TextInput addressable by its label
jest.mock('@app/components/atomic/blink-input', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { TextInput } = jest.requireActual('react-native');
  return {
    BlinkInput: ({
      label,
      value,
      onChangeText,
    }: {
      label: string;
      value: string;
      onChangeText: (text: string) => void;
    }) => ReactActual.createElement(TextInput, { testID: label, value, onChangeText }),
  };
});

jest.mock('@app/components/screen', () => {
  // The screen reads the HermesInternal global once, at module load, right after its imports
  // (this one included) resolve. Defining it here is the only way to have it present then.
  (global as unknown as { HermesInternal?: object }).HermesInternal = {};
  return {
    Screen: ({ children }: { children: React.ReactNode }) =>
      React.createElement('View', { testID: 'screen' }, children),
  };
});

const mockIsAvailable = jest.fn();
const mockOpen = jest.fn();
jest.mock('react-native-inappbrowser-reborn', () => ({
  InAppBrowser: {
    isAvailable: (...args: unknown[]) => mockIsAvailable(...args),
    open: (...args: unknown[]) => mockOpen(...args),
  },
}));

const mockClient = { name: 'apollo-client' };
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => mockClient,
}));

const mockBulletinsAdd = jest.fn();
const mockBulletinsClear = jest.fn();
let mockTestBulletins: unknown[] = [];
jest.mock('@app/components/notifications/test-bulletins-store', () => ({
  testBulletinsStore: {
    add: (...args: unknown[]) => mockBulletinsAdd(...args),
    clear: (...args: unknown[]) => mockBulletinsClear(...args),
  },
  useTestBulletins: () => mockTestBulletins,
}));

const mockActivateBeta = jest.fn();
jest.mock('@app/graphql/client-only-query', () => ({
  activateBeta: (...args: unknown[]) => mockActivateBeta(...args),
}));

const mockBetaQuery = jest.fn();
const mockDebugQuery = jest.fn();
const mockLevelQuery = jest.fn();
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ sdk: null }),
}));

jest.mock('@app/graphql/generated', () => ({
  useBetaQuery: (...args: unknown[]) => mockBetaQuery(...args),
  useDebugScreenQuery: (...args: unknown[]) => mockDebugQuery(...args),
  useLevelQuery: (...args: unknown[]) => mockLevelQuery(...args),
}));

let mockIsAuthed = true;
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

const mainInstance = {
  id: 'Main',
  name: 'Blink',
  graphqlUri: 'https://api.blink.sv/graphql',
  graphqlWsUri: 'wss://ws.blink.sv/graphql',
  authUrl: 'https://api.blink.sv',
  posUrl: 'https://pay.blink.sv',
  kycUrl: 'https://kyc.blink.sv',
  lnAddressHostname: 'blink.sv',
  blockExplorer: 'https://mempool.space/tx/',
  sparkExplorer: 'https://sparkscan.io/tx/',
  fiatUrl: 'https://fiat.blink.sv',
};

const customInstance = {
  id: 'Custom',
  name: 'Custom',
  graphqlUri: 'https://api.mine.dev/graphql',
  graphqlWsUri: 'wss://ws.mine.dev/graphql',
  authUrl: 'https://api.mine.dev',
  posUrl: 'https://pay.mine.dev',
  kycUrl: 'https://kyc.mine.dev',
  lnAddressHostname: 'mine.dev',
  blockExplorer: 'https://mempool.space/tx/',
  sparkExplorer: 'https://sparkscan.io/tx/',
  fiatUrl: 'https://fiat.mine.dev',
};

const mockSaveTokenAndInstance = jest.fn().mockResolvedValue(undefined);
let mockAppConfig: { token: string | undefined; blinkInstance: typeof mainInstance } = {
  token: 'current-token',
  blinkInstance: mainInstance,
};
jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: mockAppConfig,
    saveTokenAndInstance: mockSaveTokenAndInstance,
  }),
}));

const mockSaveProfile = jest.fn().mockResolvedValue(undefined);
let mockUsdPerSat: string | undefined;
jest.mock('@app/hooks', () => ({
  usePriceConversion: () => ({ usdPerSat: mockUsdPerSat }),
  useSaveSessionProfile: () => ({ saveProfile: mockSaveProfile }),
}));

const mockLogout = jest.fn().mockResolvedValue(undefined);
jest.mock('@app/hooks/use-logout', () => ({
  __esModule: true,
  default: () => ({ logout: mockLogout }),
}));

const mockAddDeviceToken = jest.fn();
jest.mock('@app/utils/notifications', () => ({
  addDeviceToken: (...args: unknown[]) => mockAddDeviceToken(...args),
}));

jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  __esModule: true,
  default: () => 'app-check-token-value',
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const mockCrashlyticsLog = jest.fn();
const mockCrashlyticsCrash = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    __esModule: true,
    default: () => ({ log: mockCrashlyticsLog, crash: mockCrashlyticsCrash }),
  }),
);

const mockSetString = jest.fn();
jest.mock('@react-native-clipboard/clipboard', () => ({
  __esModule: true,
  default: { setString: (...args: unknown[]) => mockSetString(...args) },
}));

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  getReadableVersion: () => '9.9.9.123',
}));

/** Text nodes mocked as host "Text" elements: their children joined into one string. */
const hasText = (text: string) =>
  screen.container
    .queryAll((node) => node.type === 'Text')
    .some((node) => node.children.join('') === text);

const isDisabled = (testID: string) =>
  screen.getByTestId(testID).props.accessibilityState?.disabled;

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockIsAuthed = true;
  mockUsdPerSat = undefined;
  mockTestBulletins = [];
  mockAppConfig = { token: 'current-token', blinkInstance: mainInstance };
  mockBetaQuery.mockReturnValue({ data: { beta: false } });
  mockDebugQuery.mockReturnValue({ data: undefined });
  mockLevelQuery.mockReturnValue({ data: undefined });
});

afterEach(() => {
  alertSpy.mockRestore();
});

describe('DeveloperScreen custom instance save', () => {
  const fillCustomInstanceAndSave = async () => {
    await render(<DeveloperScreen />);

    await fireEvent.press(screen.getByTestId('Custom Button'));
    await fireEvent.changeText(screen.getByTestId('Graphql Uri'), 'https://api.custom.com/graphql');
    await fireEvent.changeText(screen.getByTestId('Graphql Ws Uri'), 'wss://ws.custom.com/graphql');
    await fireEvent.changeText(screen.getByTestId('POS Url'), 'https://pay.custom.com');
    await fireEvent.changeText(screen.getByTestId('Kyc Url'), 'https://kyc.custom.com');
    await fireEvent.changeText(screen.getByTestId('Fiat Url'), 'https://fiat.custom.com');
    await fireEvent.changeText(screen.getByTestId('Rest Url'), 'https://api.custom.com');
    await fireEvent.changeText(screen.getByTestId('LN Address Hostname'), 'custom.com');
    await fireEvent.press(screen.getByTestId('Save Changes'));
  };

  it('saves a Custom instance with the spark explorer preset', async () => {
    await fillCustomInstanceAndSave();

    await waitFor(() => {
      expect(mockSaveTokenAndInstance).toHaveBeenCalledTimes(1);
    });

    expect(mockLogout).toHaveBeenCalledWith({ stateToDefault: false });
    expect(mockSaveTokenAndInstance).toHaveBeenCalledWith({
      instance: {
        id: 'Custom',
        name: 'Custom',
        graphqlUri: 'https://api.custom.com/graphql',
        graphqlWsUri: 'wss://ws.custom.com/graphql',
        authUrl: 'https://api.custom.com',
        posUrl: 'https://pay.custom.com',
        kycUrl: 'https://kyc.custom.com',
        fiatUrl: 'https://fiat.custom.com',
        lnAddressHostname: 'custom.com',
        blockExplorer: 'https://mempool.space/tx/',
        sparkExplorer: SPARK_EXPLORER_TX_URL,
      },
      token: '',
    });
    // Looks off: a Custom save stores the session profile twice (inside the Custom branch
    // and again after the BLINK_INSTANCES lookup misses).
    await waitFor(() => expect(mockSaveProfile).toHaveBeenCalledTimes(2));
    expect(mockSaveProfile).toHaveBeenNthCalledWith(1, '');
    expect(mockSaveProfile).toHaveBeenNthCalledWith(2, '');
  });

  it('saves a Custom instance with the token typed after switching', async () => {
    await render(<DeveloperScreen />);

    await fireEvent.press(screen.getByTestId('Custom Button'));
    expect(screen.getByTestId('Access Token').props.value).toBe('');
    await fireEvent.changeText(screen.getByTestId('Graphql Uri'), 'https://g');
    await fireEvent.changeText(screen.getByTestId('Graphql Ws Uri'), 'wss://w');
    await fireEvent.changeText(screen.getByTestId('POS Url'), 'https://p');
    await fireEvent.changeText(screen.getByTestId('Rest Url'), 'https://r');
    await fireEvent.changeText(screen.getByTestId('Access Token'), 'custom-token');
    await fireEvent.press(screen.getByTestId('Save Changes'));

    await waitFor(() => expect(mockSaveProfile).toHaveBeenCalledTimes(2));
    expect(mockSaveTokenAndInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'custom-token',
        instance: expect.objectContaining({ kycUrl: '', fiatUrl: '' }),
      }),
    );
    expect(mockSaveProfile).toHaveBeenCalledWith('custom-token');
  });

  it('saves a standard instance straight from BLINK_INSTANCES', async () => {
    await render(<DeveloperScreen />);

    await fireEvent.press(screen.getByTestId('Staging Button'));
    await fireEvent.press(screen.getByTestId('Save Changes'));

    await waitFor(() => {
      expect(mockSaveTokenAndInstance).toHaveBeenCalledTimes(1);
    });

    expect(mockSaveTokenAndInstance).toHaveBeenCalledWith({
      instance: BLINK_INSTANCES.find((instance) => instance.id === 'Staging'),
      token: '',
    });
    await waitFor(() => expect(mockSaveProfile).toHaveBeenCalledTimes(1));
    expect(mockSaveProfile).toHaveBeenCalledWith('');
  });

  it('saves a new token for the current instance', async () => {
    await render(<DeveloperScreen />);

    await fireEvent.changeText(screen.getByTestId('Access Token'), 'fresh-token');
    await fireEvent.press(screen.getByTestId('Save Changes'));

    await waitFor(() => expect(mockSaveProfile).toHaveBeenCalledTimes(1));
    expect(mockSaveTokenAndInstance).toHaveBeenCalledWith({
      instance: BLINK_INSTANCES.find((instance) => instance.id === 'Main'),
      token: 'fresh-token',
    });
    expect(mockSaveProfile).toHaveBeenCalledWith('fresh-token');
  });
});

describe('DeveloperScreen save button state', () => {
  it('is disabled until something changes', async () => {
    await render(<DeveloperScreen />);

    expect(isDisabled('Save Changes')).toBe(true);
    expect(screen.getByTestId('Access Token').props.value).toBe('current-token');
  });

  it('enables when another standard instance is picked and restores the token on switching back', async () => {
    await render(<DeveloperScreen />);

    await fireEvent.press(screen.getByTestId('Local Button'));
    expect(isDisabled('Save Changes')).toBe(false);
    expect(screen.getByTestId('Access Token').props.value).toBe('');

    await fireEvent.press(screen.getByTestId('Main Button'));
    expect(isDisabled('Save Changes')).toBe(true);
    expect(screen.getByTestId('Access Token').props.value).toBe('current-token');
  });

  it('stays disabled for Custom until every required URL is filled', async () => {
    mockAppConfig = { token: '', blinkInstance: mainInstance };
    await render(<DeveloperScreen />);

    await fireEvent.press(screen.getByTestId('Custom Button'));
    expect(isDisabled('Save Changes')).toBe(true);

    await fireEvent.changeText(screen.getByTestId('Graphql Uri'), 'https://g');
    expect(isDisabled('Save Changes')).toBe(true);
    await fireEvent.changeText(screen.getByTestId('Graphql Ws Uri'), 'wss://w');
    expect(isDisabled('Save Changes')).toBe(true);
    await fireEvent.changeText(screen.getByTestId('POS Url'), 'https://p');
    expect(isDisabled('Save Changes')).toBe(true);
    await fireEvent.changeText(screen.getByTestId('Rest Url'), 'https://r');
    expect(isDisabled('Save Changes')).toBe(false);
  });

  describe('when the current instance is Custom', () => {
    beforeEach(() => {
      mockAppConfig = { token: '', blinkInstance: customInstance };
    });

    it('prefills the custom fields from the current instance', async () => {
      await render(<DeveloperScreen />);

      expect(screen.getByTestId('Graphql Uri').props.value).toBe(customInstance.graphqlUri);
      expect(screen.getByTestId('Graphql Ws Uri').props.value).toBe(customInstance.graphqlWsUri);
      expect(screen.getByTestId('POS Url').props.value).toBe(customInstance.posUrl);
      expect(screen.getByTestId('Kyc Url').props.value).toBe(customInstance.kycUrl);
      expect(screen.getByTestId('Fiat Url').props.value).toBe(customInstance.fiatUrl);
      expect(screen.getByTestId('Rest Url').props.value).toBe(customInstance.authUrl);
      expect(screen.getByTestId('LN Address Hostname').props.value).toBe(
        customInstance.lnAddressHostname,
      );
      expect(isDisabled('Save Changes')).toBe(true);
    });

    it.each([
      'Graphql Uri',
      'Graphql Ws Uri',
      'POS Url',
      'Kyc Url',
      'Fiat Url',
      'Rest Url',
      'LN Address Hostname',
    ])('enables saving once %s differs from the current instance', async (field) => {
      await render(<DeveloperScreen />);

      await fireEvent.changeText(screen.getByTestId(field), 'https://changed');

      expect(isDisabled('Save Changes')).toBe(false);
    });

    it('stays disabled when a required URL is cleared', async () => {
      await render(<DeveloperScreen />);

      await fireEvent.changeText(screen.getByTestId('Kyc Url'), 'https://changed');
      await fireEvent.changeText(screen.getByTestId('POS Url'), '');

      expect(isDisabled('Save Changes')).toBe(true);
    });

    it('enables saving when switching away to a standard instance', async () => {
      await render(<DeveloperScreen />);

      await fireEvent.press(screen.getByTestId('Main Button'));

      expect(isDisabled('Save Changes')).toBe(false);
      expect(screen.queryByTestId('Graphql Uri')).toBeNull();
    });
  });
});

describe('DeveloperScreen account info', () => {
  it('shows the account, level, token, environment and price details', async () => {
    mockDebugQuery.mockReturnValue({
      data: { me: { id: 'u', defaultAccount: { id: 'acct-1' } } },
    });
    mockLevelQuery.mockReturnValue({
      data: { me: { id: 'u', defaultAccount: { id: 'acct-1', level: 'TWO' } } },
    });
    mockUsdPerSat = '0.0005';

    await render(<DeveloperScreen />);

    expect(mockLevelQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-only' });
    expect(hasText('9.9.9.123')).toBe(true);
    expect(hasText('acct-1')).toBe(true);
    expect(hasText('Level: TWO')).toBe(true);
    expect(hasText('Token Present: true')).toBe(true);
    expect(hasText('Blink Instance: Main')).toBe(true);
    expect(hasText(`GQL_URL: ${mainInstance.graphqlUri}`)).toBe(true);
    expect(hasText(`GQL_WS_URL: ${mainInstance.graphqlWsUri}`)).toBe(true);
    expect(hasText(`POS URL: ${mainInstance.posUrl}`)).toBe(true);
    expect(hasText(`LN Address Hostname: ${mainInstance.lnAddressHostname}`)).toBe(true);
    expect(hasText('USD per 1 sat: $0.0005')).toBe(true);
    expect(hasText('Hermes: true')).toBe(true);
    expect(hasText('app-check-token-value')).toBe(true);
    expect(screen.getByTestId('Url webview').props.value).toBe(
      'https://fiat.blink.sv?accountId=acct-1',
    );
    expect(screen.getByTestId('Url in app browser').props.value).toBe(
      'https://kyc.blink.sv?accountId=acct-1',
    );
  });

  it('shows placeholders when there is no account, level, token or price', async () => {
    mockAppConfig = { token: '', blinkInstance: mainInstance };

    await render(<DeveloperScreen />);

    expect(hasText('Level: undefined')).toBe(true);
    expect(hasText('Token Present: false')).toBe(true);
    expect(hasText('USD per 1 sat: No price data')).toBe(true);
    expect(screen.getByTestId('Url webview').props.value).toBe(
      'https://fiat.blink.sv?accountId=undefined',
    );
  });
});

describe('DeveloperScreen actions', () => {
  it('logs out and tells the user to restart', async () => {
    await render(<DeveloperScreen />);

    await act(async () => {
      await fireEvent.press(screen.getByTestId('logout button'));
    });

    expect(mockLogout).toHaveBeenCalledWith();
    expect(alertSpy).toHaveBeenCalledWith('state successfully deleted. Restart your app');
  });

  it('sends the device token only when a token is present', async () => {
    await render(<DeveloperScreen />);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('Send device token'));
    });
    expect(mockAddDeviceToken).toHaveBeenCalledWith(mockClient);

    mockAddDeviceToken.mockClear();
    mockAppConfig = { token: '', blinkInstance: mainInstance };
    await screen.rerender(<DeveloperScreen />);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('Send device token'));
    });
    expect(mockAddDeviceToken).not.toHaveBeenCalled();
  });

  it('toggles beta features off to on', async () => {
    await render(<DeveloperScreen />);

    expect(mockBetaQuery).toHaveBeenCalledWith({ skip: false });
    await act(async () => {
      await fireEvent.press(screen.getByTestId('Beta features: false'));
    });

    expect(mockActivateBeta).toHaveBeenCalledWith(mockClient, true);
  });

  it('toggles beta features on to off', async () => {
    mockBetaQuery.mockReturnValue({ data: { beta: true } });
    await render(<DeveloperScreen />);

    await act(async () => {
      await fireEvent.press(screen.getByTestId('Beta features: true'));
    });

    expect(mockActivateBeta).toHaveBeenCalledWith(mockClient, false);
  });

  it('skips the beta query and treats beta as off when signed out', async () => {
    mockIsAuthed = false;
    mockBetaQuery.mockReturnValue({ data: undefined });

    await render(<DeveloperScreen />);

    expect(mockBetaQuery).toHaveBeenCalledWith({ skip: true });
    expect(screen.getByTestId('Beta features: false')).toBeTruthy();
  });

  it('reloads the app and triggers a test crash in dev builds', async () => {
    const reloadSpy = jest.spyOn(DevSettings, 'reload').mockImplementation(() => {});
    await render(<DeveloperScreen />);

    await fireEvent.press(screen.getByTestId('Reload'));
    await fireEvent.press(screen.getByTestId('Crash test'));

    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(mockCrashlyticsLog).toHaveBeenCalledWith('Testing crash');
    expect(mockCrashlyticsCrash).toHaveBeenCalledTimes(1);
    reloadSpy.mockRestore();
  });

  it('hides the dev-only buttons outside dev builds', async () => {
    const globalWithDev = global as unknown as { __DEV__: boolean };
    const previous = globalWithDev.__DEV__;
    globalWithDev.__DEV__ = false;
    try {
      await render(<DeveloperScreen />);

      expect(screen.queryByTestId('Reload')).toBeNull();
      expect(screen.queryByTestId('Crash test')).toBeNull();
    } finally {
      globalWithDev.__DEV__ = previous;
    }
  });

  it('navigates to the webview with the edited url', async () => {
    await render(<DeveloperScreen />);

    await fireEvent.changeText(screen.getByTestId('Url webview'), 'https://example.com');
    await fireEvent.press(screen.getByTestId('Navigate to webview'));

    expect(mockNavigate).toHaveBeenCalledWith('webView', {
      url: 'https://example.com',
      allowArbitraryUrl: true,
    });
  });

  it('adds a KYC onboarding test bulletin', async () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1234);
    await render(<DeveloperScreen />);

    await fireEvent.press(screen.getByTestId('Onboarding Phase 1: KYC'));

    expect(mockBulletinsAdd).toHaveBeenCalledWith({
      id: 'test-deeplink-1234',
      title: 'Blink Private is here!',
      body: 'Sign up to get your Visa card and more.',
      type: 'deep-link',
      deepLink: 'card/onboarding',
    });
    nowSpy.mockRestore();
  });

  it('offers to clear test bulletins only when some exist', async () => {
    await render(<DeveloperScreen />);
    expect(screen.queryByTestId('Clear All Test Notifications')).toBeNull();

    mockTestBulletins = [{ id: 'b1' }];
    await screen.rerender(<DeveloperScreen />);
    await fireEvent.press(screen.getByTestId('Clear All Test Notifications'));

    expect(mockBulletinsClear).toHaveBeenCalledTimes(1);
  });

  it('copies and shares the access token', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await render(<DeveloperScreen />);

    await act(async () => {
      await fireEvent.press(screen.getByTestId('Copy access token'));
      await fireEvent.press(screen.getByTestId('Share access token'));
    });

    expect(mockSetString).toHaveBeenCalledWith('current-token');
    expect(alertSpy).toHaveBeenCalledWith('Token copied in clipboard.');
    expect(shareSpy).toHaveBeenCalledWith({ message: 'current-token' });
    shareSpy.mockRestore();
  });

  it('disables copying and sharing when there is no token', async () => {
    mockAppConfig = { token: undefined, blinkInstance: mainInstance };
    await render(<DeveloperScreen />);

    expect(isDisabled('Copy access token')).toBe(true);
    expect(isDisabled('Share access token')).toBe(true);
  });
});

describe('DeveloperScreen in-app browser', () => {
  const pressOpen = async () => {
    await act(async () => {
      await fireEvent.press(screen.getByTestId('Open in app browser'));
    });
  };

  it('opens the edited url in the in-app browser and shows the result', async () => {
    mockIsAvailable.mockResolvedValue(true);
    mockOpen.mockResolvedValue({ type: 'cancel' });
    await render(<DeveloperScreen />);

    await fireEvent.changeText(screen.getByTestId('Url in app browser'), 'https://kyc.test');
    await pressOpen();

    expect(mockOpen).toHaveBeenCalledWith(
      'https://kyc.test',
      expect.objectContaining({
        dismissButtonStyle: 'cancel',
        modalPresentationStyle: 'fullScreen',
        showTitle: true,
        hasBackButton: true,
        headers: { 'my-custom-header': 'my custom header value' },
      }),
    );
    expect(alertSpy).toHaveBeenCalledWith('{"type":"cancel"}');
  });

  it('falls back to the system browser when the in-app browser is unavailable', async () => {
    mockIsAvailable.mockResolvedValue(false);
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<DeveloperScreen />);

    await pressOpen();

    expect(openUrlSpy).toHaveBeenCalledWith('https://kyc.blink.sv?accountId=undefined');
    expect(mockOpen).not.toHaveBeenCalled();
    openUrlSpy.mockRestore();
  });

  it('alerts the error message when opening fails', async () => {
    mockIsAvailable.mockRejectedValue(new Error('browser broke'));
    await render(<DeveloperScreen />);

    await pressOpen();

    expect(alertSpy).toHaveBeenCalledWith('browser broke');
  });

  it('stays silent when something other than an Error is thrown', async () => {
    mockIsAvailable.mockRejectedValue('not an error');
    await render(<DeveloperScreen />);

    await pressOpen();

    expect(alertSpy).not.toHaveBeenCalled();
  });
});

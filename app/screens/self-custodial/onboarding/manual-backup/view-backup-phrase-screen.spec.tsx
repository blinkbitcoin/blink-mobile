import { HEADER_ICON_TOUCH_SIZE } from '@app/components/header-no-glass';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ViewBackupPhraseScreen } from '@app/screens/self-custodial/onboarding/manual-backup/view-backup-phrase-screen';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import {
  ContextForScreen,
  ContextForScreenWithTheme,
} from '../../../../../__tests__/screens/helper';

const mockNavigate = jest.fn();
const mockPush = jest.fn();
const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();
const mockDispatch = jest.fn();
/** One object for every render, like the real hook: the auth gate's effect is keyed
 *  on it, and a fresh object per render would re-prompt on every re-render. */
const mockNavigation = {
  navigate: mockNavigate,
  push: mockPush,
  goBack: mockGoBack,
  setOptions: mockSetOptions,
  dispatch: mockDispatch,
  getState: () => ({ key: 'stack-key' }),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ key: 'view-backup-phrase-route-key' }),
}));

/** The gate removes the screen by name rather than saying "back", so a result
 *  landing after something else was pushed cannot pop that instead. */
const expectGateBouncedTheScreen = () => {
  expect(mockDispatch).toHaveBeenCalledTimes(1);
  const [action] = mockDispatch.mock.calls[0];
  expect(action.source).toBe('view-backup-phrase-route-key');
};

const mockIsSensorAvailable = jest.fn();
const mockAuthenticate = jest.fn();
jest.mock('@app/utils/biometricAuthentication', () => ({
  __esModule: true,
  default: {
    isSensorAvailable: (...args: unknown[]) => mockIsSensorAvailable(...args),
    authenticate: (...args: unknown[]) => mockAuthenticate(...args),
  },
}));

const mockReleaseScreenSecurity = jest.fn(() => Promise.resolve());
let mockLeaseReady: Promise<void> = Promise.resolve();
jest.mock('@app/utils/screen-security', () => ({
  acquireScreenSecurity: () => ({
    ready: mockLeaseReady,
    release: mockReleaseScreenSecurity,
  }),
}));

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: Error) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const renderHeaderRight = () => {
  const calls = mockSetOptions.mock.calls;
  const lastOptions = calls[calls.length - 1]?.[0];
  if (!lastOptions?.headerRight) throw new Error('headerRight was not set');
  return render(<ContextForScreen>{lastOptions.headerRight()}</ContextForScreen>);
};

// `headerRightNoGlass` writes `headerRight` for Android and
// `unstable_headerRightItems` for iOS, so a header is only truly absent when
// neither key was ever handed a renderer.
const headerRightWasInstalled = () =>
  mockSetOptions.mock.calls.some(
    ([options]) => options?.headerRight || options?.unstable_headerRightItems,
  );

const mockCopyToClipboard = jest.fn();
jest.mock('@app/hooks', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
  // The gate is the subject under test here: real hooks, mocked native layers.
  useLocalAuthGate: jest.requireActual('@app/hooks/use-local-auth-gate').useLocalAuthGate,
  useAuthGateFailureHandler: jest.requireActual('@app/hooks/use-local-auth-gate')
    .useAuthGateFailureHandler,
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({ sparkCompatibleWalletsUrl: 'https://spark.example' }),
}));

/** Wrapped in a jest.fn so the deferral is assertable: the mnemonic must not be
 *  pulled while authentication is pending. */
const mockUseWalletMnemonic = jest.fn(
  () => 'youth indicate void nation bundle execute ritual artwork harvest genuine plunge captain',
);
jest.mock('@app/screens/self-custodial/onboarding/hooks/use-wallet-mnemonic', () => ({
  useWalletMnemonic: () => mockUseWalletMnemonic(),
}));

const mockOpenExternalUrl = jest.fn();
jest.mock('@app/utils/external', () => ({
  openExternalUrl: (...args: unknown[]) => mockOpenExternalUrl(...args),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

loadLocale('en');
const LL = i18nObject('en');

describe('ViewBackupPhraseScreen', () => {
  let mockReadIsBiometricsEnabled: jest.SpyInstance;
  let mockReadIsPinEnabled: jest.SpyInstance;

  /** The pin challenge resolves through callbacks handed to the pin route. */
  const challengeParams = () => mockPush.mock.calls.find(([routeName]) => routeName === 'pin')?.[1];

  beforeEach(() => {
    jest.clearAllMocks();
    // no factor configured by default: the reveal keeps its one-tap access
    // (the screen's explicit `required: false` product decision)
    mockReadIsBiometricsEnabled = jest
      .spyOn(KeyStoreWrapper, 'readIsBiometricsEnabled')
      .mockResolvedValue({ status: 'no' });
    mockReadIsPinEnabled = jest
      .spyOn(KeyStoreWrapper, 'readIsPinEnabled')
      .mockResolvedValue({ status: 'no' });
    mockIsSensorAvailable.mockResolvedValue(true);
    mockLeaseReady = Promise.resolve();
  });

  /** Until the screen guard is actually on, neither the words nor the header Copy
   *  action may exist — a pending or failed registration must not paint the
   *  mnemonic. */
  describe('screen security gate', () => {
    it('shows no words and installs no Copy action while registration is pending', async () => {
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      const { queryByText } = await render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      );
      await act(async () => {});

      expect(queryByText('youth')).toBeNull();
      expect(headerRightWasInstalled()).toBe(false);

      registration.resolve(undefined);
      await waitFor(() => expect(queryByText('youth')).toBeTruthy());
      expect(headerRightWasInstalled()).toBe(true);
    });

    it('keeps the words unmounted after registration fails', async () => {
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      const { queryByText, findByTestId } = await render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      );
      await act(async () => {});
      registration.reject(new Error('native failure'));

      expect(await findByTestId('screen-security-retry')).toBeTruthy();
      expect(queryByText('youth')).toBeNull();
      expect(headerRightWasInstalled()).toBe(false);
    });

    /** The prompt shows nothing sensitive, so it runs while the guard registers,
     *  and the words still wait for both. */
    it('keeps the words hidden after authenticating until the guard is on', async () => {
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
      mockAuthenticate.mockImplementation((_desc: string, onSuccess: () => void) => {
        onSuccess();
      });
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      const { queryByText } = await render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      );
      await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1));

      expect(queryByText('youth')).toBeNull();
      expect(mockUseWalletMnemonic).not.toHaveBeenCalled();

      registration.resolve(undefined);
      await waitFor(() => expect(queryByText('youth')).toBeTruthy());
    });
  });

  /** A theme flip re-acquires the guard to apply the new mask color, and the gate
   *  mounts its content again while that lands. The authentication is held above
   *  the gate, so it survives that. */
  describe('a theme flip after the gate opened', () => {
    const renderInMode = (mode: 'light' | 'dark') => (
      <ContextForScreenWithTheme mode={mode}>
        <ViewBackupPhraseScreen />
      </ContextForScreenWithTheme>
    );

    it('does not prompt again for a user who already authenticated', async () => {
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
      mockAuthenticate.mockImplementation((_desc: string, onSuccess: () => void) => {
        onSuccess();
      });

      const { getByText, rerender } = await render(renderInMode('light'));
      await waitFor(() => expect(getByText('youth')).toBeTruthy());

      await rerender(renderInMode('dark'));
      await act(async () => {});

      // The gate did re-activate: the first lease was handed back for a new one.
      expect(mockReleaseScreenSecurity).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(getByText('youth')).toBeTruthy());
      expect(mockAuthenticate).toHaveBeenCalledTimes(1);
    });

    it('still accepts a pin challenge that was on screen when the theme flipped', async () => {
      mockReadIsPinEnabled.mockResolvedValue({ status: 'yes' });

      const { getByText, rerender } = await render(renderInMode('light'));
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          'pin',
          expect.objectContaining({ screenPurpose: 'ChallengePin' }),
        ),
      );

      await rerender(renderInMode('dark'));
      await act(async () => {});
      expect(mockReleaseScreenSecurity).toHaveBeenCalledTimes(1);

      await act(async () => challengeParams().onChallengeSuccess());

      await waitFor(() => expect(getByText('youth')).toBeTruthy());
      expect(mockPush).toHaveBeenCalledTimes(1);
    });
  });

  it('renders all 12 words once the mnemonic loads', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    expect(getByText('captain')).toBeTruthy();
    expect(getByText('execute')).toBeTruthy();
    expect(getByText('genuine')).toBeTruthy();
  });

  it('shows the Copy button in the header and the spark-compatible wallet link', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    expect(getByText(LL.BackupScreen.ManualBackup.Phrase.sparkCompatibleLink())).toBeTruthy();

    const { getByText: getHeaderText } = await renderHeaderRight();
    expect(getHeaderText(LL.BackupScreen.ManualBackup.Phrase.copy())).toBeTruthy();
  });

  it('announces the Copy button by its visible label, not the test id', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());

    const { getByTestId } = await renderHeaderRight();
    const button = getByTestId('backup-phrase-copy');
    // `testProps` sets accessibilityLabel to the test id; the explicit
    // accessibilityLabel after the spread must win.
    expect(button.props.accessibilityLabel).toBe(LL.BackupScreen.ManualBackup.Phrase.copy());
    // `hitSlop` never reaches past the native header item, so the box itself is 48dp.
    expect(button.props.hitSlop).toBeUndefined();
    expect(StyleSheet.flatten(button.props.style)).toMatchObject({
      minWidth: HEADER_ICON_TOUCH_SIZE,
      minHeight: HEADER_ICON_TOUCH_SIZE,
      alignItems: 'flex-end',
      justifyContent: 'center',
    });
  });

  it('renders the do-not-share warning card', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    expect(getByText(LL.BackupScreen.ManualBackup.Phrase.doNotShareWarning())).toBeTruthy();
  });

  it('copies the full mnemonic to the clipboard', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    const { getByText: getHeaderText } = await renderHeaderRight();
    await fireEvent.press(getHeaderText(LL.BackupScreen.ManualBackup.Phrase.copy()));

    expect(mockCopyToClipboard).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('captain'),
        message: LL.BackupScreen.ManualBackup.Phrase.copiedToast(),
      }),
    );
  });

  it('opens the spark-compatible link from the info banner', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Phrase.sparkCompatibleLink()));

    expect(mockOpenExternalUrl).toHaveBeenCalledWith('https://spark.example');
  });

  it('renders the Test your backup CTA', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    expect(getByText(LL.BackupScreen.ManualBackup.Phrase.testBackup())).toBeTruthy();
  });

  it('navigates to confirm with challenges and the dynamic success message', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Phrase.testBackup()));

    expect(mockNavigate).toHaveBeenCalledWith(
      'selfCustodialBackupPhraseConfirm',
      expect.objectContaining({
        challenges: expect.arrayContaining([
          expect.objectContaining({
            index: expect.any(Number),
            word: expect.any(String),
          }),
        ]),
        successMessage: LL.BackupScreen.ManualBackup.Success.testSuccess(),
      }),
    );
  });

  it('does not prompt for biometrics when the setting is disabled', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    expect(mockAuthenticate).not.toHaveBeenCalled();
  });

  it('shows the phrase after successful biometric auth when the setting is enabled', async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
    mockAuthenticate.mockImplementation((_desc: string, onSuccess: () => void) => {
      onSuccess();
    });

    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());
    expect(mockAuthenticate).toHaveBeenCalledWith(
      LL.BackupScreen.ManualBackup.Phrase.authDescription(),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('goes back without showing the phrase when biometric auth fails', async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
    mockAuthenticate.mockImplementation(
      (_desc: string, _onSuccess: () => void, onFail: () => void) => {
        onFail();
      },
    );

    const { queryByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(1));
    expectGateBouncedTheScreen();
    expect(mockToastShow).toHaveBeenCalledTimes(1);
    expect(queryByText('youth')).toBeNull();
    expect(mockUseWalletMnemonic).not.toHaveBeenCalled();
  });

  it('does not show the phrase while biometric auth is pending', async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
    mockAuthenticate.mockImplementation(() => {
      // user has not responded to the prompt yet
    });

    const { queryByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1));
    expect(queryByText('youth')).toBeNull();
    // The deferral: nothing has pulled the mnemonic out of the keystore yet.
    expect(mockUseWalletMnemonic).not.toHaveBeenCalled();
  });

  it('does not install the header Copy button while biometric auth is pending', async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
    mockAuthenticate.mockImplementation(() => {
      // user has not responded to the prompt yet
    });

    await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1));

    // The header is installed from a useLayoutEffect that sits above the
    // `!authenticated` early return, so an ungated version would mount a Copy
    // button that hands out the whole mnemonic before the prompt is answered.
    expect(headerRightWasInstalled()).toBe(false);
    expect(mockCopyToClipboard).not.toHaveBeenCalled();
  });

  it('does not install the header Copy button when biometric auth fails', async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
    mockAuthenticate.mockImplementation(
      (_desc: string, _onSuccess: () => void, onFail: () => void) => {
        onFail();
      },
    );

    await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(1));
    expect(headerRightWasInstalled()).toBe(false);
  });

  it('installs the header Copy button once biometric auth succeeds', async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
    mockAuthenticate.mockImplementation((_desc: string, onSuccess: () => void) => {
      onSuccess();
    });

    const { getByText } = await render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    );

    await waitFor(() => expect(getByText('youth')).toBeTruthy());

    const { getByText: getHeaderText } = await renderHeaderRight();
    await fireEvent.press(getHeaderText(LL.BackupScreen.ManualBackup.Phrase.copy()));

    expect(mockCopyToClipboard).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('captain'),
      }),
    );
  });

  describe('pin fallback', () => {
    it('challenges the pin for a pin-only user instead of waving them through', async () => {
      /** The headline fix: pin on, biometrics off used to open the phrase with no
       *  challenge at all. */
      mockReadIsPinEnabled.mockResolvedValue({ status: 'yes' });

      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      );

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          'pin',
          expect.objectContaining({ screenPurpose: 'ChallengePin' }),
        ),
      );
      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(queryByText('youth')).toBeNull();
      expect(headerRightWasInstalled()).toBe(false);
      expect(mockUseWalletMnemonic).not.toHaveBeenCalled();

      await act(async () => challengeParams().onChallengeSuccess());

      await waitFor(() => expect(getByText('youth')).toBeTruthy());
      expect(mockUseWalletMnemonic).toHaveBeenCalled();
    });

    it('falls back to the pin challenge when the biometric prompt fails', async () => {
      mockReadIsPinEnabled.mockResolvedValue({ status: 'yes' });
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
      mockAuthenticate.mockImplementation(
        (_desc: string, _onSuccess: () => void, onFail: () => void) => {
          onFail();
        },
      );

      const { queryByText } = await render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      );

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          'pin',
          expect.objectContaining({ screenPurpose: 'ChallengePin' }),
        ),
      );
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(queryByText('youth')).toBeNull();

      await act(async () => challengeParams().onChallengeFailure());

      expectGateBouncedTheScreen();
      /** A deliberate decline bounces silently — the user cancelled and knows
       *  why; the settings-advice toast is for the can't-authenticate causes. */
      expect(mockToastShow).not.toHaveBeenCalled();
      expect(queryByText('youth')).toBeNull();
    });

    it('fails closed when biometrics is enabled but the sensor is gone and no pin is set', async () => {
      /** The old gate's second fail-open: a user with biometrics enabled whose
       *  enrolment vanished sailed straight through to the phrase. */
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
      mockIsSensorAvailable.mockResolvedValue(false);

      const { queryByText } = await render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      );

      await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(1));
      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(queryByText('youth')).toBeNull();
      expect(mockUseWalletMnemonic).not.toHaveBeenCalled();
    });
  });
});

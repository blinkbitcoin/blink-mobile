import theme from '@app/rne-theme/theme';
import { SecurityScreen } from '@app/screens/settings-screen/security-screen';
import { PersistentStateContext } from '@app/store/persistent-state';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { AccountType } from '@app/types/wallet';
import { PinScreenPurpose } from '@app/utils/enum';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert, type AlertButton } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

const mockActiveAccount = jest.fn();
const mockBackupState = jest.fn();
const mockNavigate = jest.fn();
const mockIsAtLeastLevelOne = jest.fn();
const mockSettingsData = jest.fn();
const mockUseFocusEffect = jest.fn();
const mockGetIsBiometricsEnabled = jest.fn();
const mockGetIsPinEnabled = jest.fn();
const mockRemovePin = jest.fn();
const mockClearPinFailureState = jest.fn();
const mockSetIsBiometricsEnabled = jest.fn();
const mockRemoveIsBiometricsEnabled = jest.fn();
const mockToastShow = jest.fn();
const mockEmailDelete = jest.fn();
const mockRegistrationInitiate = jest.fn();
const mockUpdateState = jest.fn();
const mockResetState = jest.fn();
const mockIsSelfCustodial = jest.fn();
const mockIsCardBackendAvailable = jest.fn();
const mockUseCardData = jest.fn();

jest.mock('@app/hooks/use-is-self-custodial-account', () => ({
  useIsSelfCustodialAccount: () => mockIsSelfCustodial(),
}));

jest.mock('@app/hooks/use-is-card-backend-available', () => ({
  useIsCardBackendAvailable: () => mockIsCardBackendAvailable(),
}));

jest.mock('@app/hooks/use-card-data', () => ({
  useCardData: (options: { skip?: boolean }) => mockUseCardData(options),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount() }),
}));

jest.mock('@app/self-custodial/providers/backup-state', () => ({
  ...jest.requireActual('@app/self-custodial/providers/backup-state'),
  useBackupState: () => ({ backupState: mockBackupState() }),
}));

jest.mock('@app/graphql/generated', () => ({
  CardStatus: {
    Active: 'ACTIVE',
    Canceled: 'CANCELED',
    Failed: 'FAILED',
    Locked: 'LOCKED',
    NotActivated: 'NOT_ACTIVATED',
    Requested: 'REQUESTED',
  },
  useSettingsScreenQuery: () => ({ data: mockSettingsData() }),
  useUserEmailDeleteMutation: () => [mockEmailDelete, { loading: false }],
  useUserEmailRegistrationInitiateMutation: () => [mockRegistrationInitiate, { loading: false }],
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => true,
}));

jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => ({ isAtLeastLevelOne: mockIsAtLeastLevelOne() }),
}));

jest.mock('@apollo/client', () => ({
  gql: () => undefined,
}));

jest.mock('@apollo/client/react', () => ({
  useApolloClient: () => ({}),
}));

/** The real Switch renders, so the hide-balance row can be driven by testID. */
jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  return {
    __esModule: true,
    default: {
      View: RNView,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
    View: RNView,
  };
});

jest.mock('@app/utils/biometricAuthentication', () => ({
  __esModule: true,
  default: {
    /** The screen reads the probe's full answer: `isSensorAvailable` collapses
     *  "no sensor" and "nothing enrolled" into one false, and those two get
     *  different copy. */
    readSensorAvailability: jest.fn().mockResolvedValue('unavailable'),
    isSensorAvailable: jest.fn().mockResolvedValue(false),
    authenticate: jest.fn(),
  },
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    getIsBiometricsEnabled: () => mockGetIsBiometricsEnabled(),
    getIsPinEnabled: () => mockGetIsPinEnabled(),
    removePin: () => mockRemovePin(),
    setIsBiometricsEnabled: () => mockSetIsBiometricsEnabled(),
    removeIsBiometricsEnabled: () => mockRemoveIsBiometricsEnabled(),
    clearPinFailureState: () => mockClearPinFailureState(),
  },
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (callback: () => void) => mockUseFocusEffect(callback),
  useNavigation: () => ({
    navigate: mockNavigate,
    isFocused: () => true,
    addListener: () => () => {},
  }),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) =>
    jest.requireActual('react').createElement('View', null, children),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AuthenticationScreen: {
        setUpAuthenticationDescription: () => 'Set up authentication',
      },
      AccountScreen: {
        emailUnverified: () => 'Email not verified',
        emailUnverifiedContent: () => 'Send the code again?',
      },
      common: {
        cancel: () => 'Cancel',
        ok: () => 'OK',
        switch: () => 'switch',
      },
      SecurityScreen: {
        biometricTitle: () => 'Biometric',
        biometricDescription: () => 'Unlock with fingerprint or facial recognition.',
        hideBalanceTitle: () => 'Always hide balance',
        pinTitle: () => 'PIN code',
        pinDescription: () => 'Set a 4-digit numerical PIN to unlock',
        cardPinTitle: () => 'Card PIN',
        cardPinDescription: () => "Change your Blink Card's PIN. It's separate from the PIN code.",
        biometryNotAvailable: () => 'Biometry not available',
        biometryNotEnrolled: () => 'Biometry not enrolled',
        securityScore: {
          title: ({ done, total }: { done: number; total: number }) =>
            `Security score ${done}/${total}`,
          levelLow: () => 'low',
          levelMedium: () => 'medium',
          levelHigh: () => 'high',
          set: () => 'Set',
          enabled: () => 'Enabled',
          signals: {
            cloudBackup: () => 'Cloud backup',
            manualBackup: () => 'Manual backup',
            appLock: () => 'Biometrics/PIN',
            hideBalance: () => 'Hide balance',
            twoFactor: () => 'Two-factor authentication (2FA)',
            emailVerified: () => 'Verified email',
          },
        },
      },
    },
  }),
}));

type SecurityScreenProps = React.ComponentProps<typeof SecurityScreen>;

const baseState: PersistentState = {
  schemaVersion: 24,
  blinkInstance: { id: 'Main' },
  blinkAuthToken: '',
};

/** Declared at module scope so `rerender(screenElement())` re-renders the same
 *  component type and keeps the state the screen has already written. */
const Harness: React.FC<{ initialState: PersistentState }> = ({ initialState }) => {
  const [persistentState, setPersistentState] = React.useState(initialState);

  return (
    <PersistentStateContext.Provider
      value={{
        persistentState,
        updateState: (update) => {
          mockUpdateState(update);
          setPersistentState((prev) => update(prev) ?? prev);
        },
        resetState: mockResetState,
        clearToken: async () => true,
      }}
    >
      <ThemeProvider theme={theme}>
        <SecurityScreen
          navigation={{ navigate: mockNavigate } as unknown as SecurityScreenProps['navigation']}
          route={
            {
              params: { mIsBiometricsEnabled: false, mIsPinEnabled: false },
            } as unknown as SecurityScreenProps['route']
          }
        />
      </ThemeProvider>
    </PersistentStateContext.Provider>
  );
};

const screenElement = (initialState: PersistentState = baseState) => (
  <Harness initialState={initialState} />
);

const renderScreen = async (initialState?: PersistentState) => render(screenElement(initialState));

const hideBalanceChecked = (element: ReactTestInstance): boolean =>
  element.props.accessibilityState.checked;

const focusCallbacks = (): (() => void)[] =>
  mockUseFocusEffect.mock.calls.map(([callback]) => callback);

const pressAlertButton = async (label: string) => {
  const [, , buttons] = jest.mocked(Alert.alert).mock.calls[0];
  const button = (buttons as AlertButton[]).find(({ text }) => text === label);

  await button?.onPress?.();
};

const applyDefaultMocks = () => {
  jest.clearAllMocks();
  mockActiveAccount.mockReturnValue({ type: AccountType.SelfCustodial });
  mockIsSelfCustodial.mockReturnValue(true);
  mockIsCardBackendAvailable.mockReturnValue(true);
  mockUseCardData.mockReturnValue({ card: undefined });
  mockBackupState.mockReturnValue({ status: 'none', method: null });
  mockIsAtLeastLevelOne.mockReturnValue(true);
  mockSettingsData.mockReturnValue({
    me: { totpEnabled: false, email: { address: null, verified: false } },
  });
  mockGetIsBiometricsEnabled.mockResolvedValue(false);
  mockGetIsPinEnabled.mockResolvedValue(false);
  mockRemovePin.mockResolvedValue(true);
  mockSetIsBiometricsEnabled.mockResolvedValue(true);
  mockRemoveIsBiometricsEnabled.mockResolvedValue(true);
  mockClearPinFailureState.mockResolvedValue(true);
  mockEmailDelete.mockResolvedValue({ data: {} });
  mockRegistrationInitiate.mockResolvedValue({
    data: {
      userEmailRegistrationInitiate: {
        errors: [],
        emailRegistrationId: 'registration-id',
      },
    },
  });
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
};

describe('SecurityScreen card PIN', () => {
  beforeEach(() => {
    applyDefaultMocks();
    mockIsSelfCustodial.mockReturnValue(false);
  });

  it.each(['ACTIVE', 'LOCKED'])(
    "offers the card PIN right under the app's PIN code for a card that is %s",
    async (status) => {
      mockUseCardData.mockReturnValue({ card: { id: 'card-1', status } });
      const { getAllByText, getByText } = await renderScreen();

      const titles = getAllByText(/^(PIN code|Card PIN|Security score .+)$/);
      expect(titles.map((node) => node.props.children).slice(0, 2)).toEqual([
        'PIN code',
        'Card PIN',
      ]);
      expect(
        getByText("Change your Blink Card's PIN. It's separate from the PIN code."),
      ).toBeTruthy();
    },
  );

  it('opens Change PIN from the card PIN row', async () => {
    mockUseCardData.mockReturnValue({ card: { id: 'card-1', status: 'ACTIVE' } });
    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('card-pin-row'));

    expect(mockNavigate).toHaveBeenCalledWith('cardChangePinScreen');
  });

  it('leaves the card PIN out without a card', async () => {
    const { queryByTestId } = await renderScreen();

    expect(mockUseCardData).toHaveBeenCalledWith({ skip: false });
    expect(queryByTestId('card-pin-row')).toBeNull();
  });

  it.each(['CANCELED', 'FAILED', 'REQUESTED', 'NOT_ACTIVATED'])(
    'leaves the card PIN out for a card that is %s, as Home does',
    async (status) => {
      mockUseCardData.mockReturnValue({ card: { id: 'card-1', status } });
      const { queryByTestId } = await renderScreen();

      expect(queryByTestId('card-pin-row')).toBeNull();
    },
  );

  it('does not look for a card on a self-custodial account', async () => {
    mockIsSelfCustodial.mockReturnValue(true);
    await renderScreen();

    expect(mockUseCardData).toHaveBeenCalledWith({ skip: true });
  });

  it('does not look for a card where the card service is not live', async () => {
    mockIsCardBackendAvailable.mockReturnValue(false);
    await renderScreen();

    expect(mockUseCardData).toHaveBeenCalledWith({ skip: true });
  });
});

describe('SecurityScreen security score card', () => {
  beforeEach(applyDefaultMocks);

  it('shows the card for a self-custodial account', async () => {
    const { getByTestId } = await renderScreen();

    expect(getByTestId('security-score-card')).toBeTruthy();
  });

  /** Queries return matches in tree order, so this pins both the toggle order
   *  and the card sitting below all of them. */
  it('renders the card under the device toggles', async () => {
    const { getAllByText } = await renderScreen();

    const sectionTitles = getAllByText(
      /^(Biometric|Always hide balance|PIN code|Security score .+)$/,
    );

    expect(sectionTitles.map((node) => node.props.children)).toEqual([
      'Biometric',
      'Always hide balance',
      'PIN code',
      'Security score 0/4',
    ]);
  });

  it('shows account signals for a custodial account instead of backup rows', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });

    const { getByTestId, queryByTestId } = await renderScreen();

    expect(getByTestId('security-score-twoFactor')).toBeTruthy();
    expect(getByTestId('security-score-emailVerified')).toBeTruthy();
    expect(queryByTestId('security-score-cloudBackup')).toBeNull();
  });

  it('shows only device signals for a level-0 custodial account', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });
    mockIsAtLeastLevelOne.mockReturnValue(false);

    const { getByTestId, queryByTestId } = await renderScreen();

    expect(getByTestId('security-score-appLock')).toBeTruthy();
    expect(getByTestId('security-score-hideBalance')).toBeTruthy();
    expect(queryByTestId('security-score-twoFactor')).toBeNull();
    expect(queryByTestId('security-score-emailVerified')).toBeNull();
  });

  it('routes the 2FA signal to TOTP registration', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });

    const { getByTestId } = await renderScreen();
    await fireEvent.press(getByTestId('security-score-twoFactor'));

    expect(mockNavigate).toHaveBeenCalledWith('totpRegistrationInitiate', {
      offersOnboarding: true,
    });
  });

  it('routes the email signal to email registration', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });

    const { getByTestId } = await renderScreen();
    await fireEvent.press(getByTestId('security-score-emailVerified'));

    expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationInitiate');
  });

  /** Registration is refused while the account already holds an address, so the
   *  card can't send this user through the sign-up screen (#4076 review). */
  it('re-verifies instead of registering when the address is already on the account', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });
    mockSettingsData.mockReturnValue({
      me: {
        totpEnabled: false,
        email: { address: 'someone@example.com', verified: false },
      },
    });

    const { getByTestId } = await renderScreen();
    await fireEvent.press(getByTestId('security-score-emailVerified'));

    expect(Alert.alert).toHaveBeenCalledWith(
      'Email not verified',
      'Send the code again?',
      expect.any(Array),
    );
    expect(mockNavigate).not.toHaveBeenCalledWith('emailRegistrationInitiate');
  });

  it('takes the confirmed re-verification to the code screen', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });
    mockSettingsData.mockReturnValue({
      me: {
        totpEnabled: false,
        email: { address: 'someone@example.com', verified: false },
      },
    });

    const { getByTestId } = await renderScreen();
    await fireEvent.press(getByTestId('security-score-emailVerified'));
    await act(async () => {
      await pressAlertButton('OK');
    });

    expect(mockEmailDelete).toHaveBeenCalledWith({ fetchPolicy: 'no-cache' });
    expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationValidate', {
      email: 'someone@example.com',
      emailRegistrationId: 'registration-id',
    });
  });

  it('routes the cloud-backup signal straight to the cloud backup screen', async () => {
    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('security-score-cloudBackup'));

    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialCloudBackup');
  });

  it('routes the manual-backup signal to the manual backup chain', async () => {
    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('security-score-manualBackup'));

    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSecurityChecks');
  });

  it('routes the app-lock signal into the existing biometric enrollment flow', async () => {
    const BiometricWrapper = jest.requireMock('@app/utils/biometricAuthentication').default;
    BiometricWrapper.readSensorAvailability.mockResolvedValue('available');

    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('security-score-appLock'));

    await waitFor(() => expect(BiometricWrapper.authenticate).toHaveBeenCalled());
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /** The signal is satisfied by biometrics OR a pin, so its action must not dead
   *  end on a device that cannot do the first — it used to report a biometrics
   *  error and leave the card with nothing the user could act on. */
  describe('the app-lock signal when biometrics cannot be used', () => {
    const biometrics = () => jest.requireMock('@app/utils/biometricAuthentication').default;

    it('opens the set-pin screen when there is no sensor', async () => {
      biometrics().readSensorAvailability.mockResolvedValue('unavailable');

      const { getByTestId } = await renderScreen();

      await fireEvent.press(getByTestId('security-score-appLock'));

      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith('pin', {
          screenPurpose: PinScreenPurpose.SetPin,
        }),
      );
      expect(biometrics().authenticate).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it('opens the set-pin screen when the sensor has no enrolment', async () => {
      biometrics().readSensorAvailability.mockResolvedValue('notEnrolled');

      const { getByTestId } = await renderScreen();

      await fireEvent.press(getByTestId('security-score-appLock'));

      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith('pin', {
          screenPurpose: PinScreenPurpose.SetPin,
        }),
      );
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    /** The way out the probe cannot see: the sensor works, the prompt opens, and
     *  the user closes it. That is still a tap on "Set" with nothing to show for
     *  it, so it is a dead end like any other. */
    it('opens the set-pin screen when the OS prompt is cancelled', async () => {
      biometrics().readSensorAvailability.mockResolvedValue('available');
      biometrics().authenticate.mockImplementation(
        (_description: string, _onSuccess: () => void, onFailure: () => void) => onFailure(),
      );

      const { getByTestId } = await renderScreen();

      await fireEvent.press(getByTestId('security-score-appLock'));

      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith('pin', {
          screenPurpose: PinScreenPurpose.SetPin,
        }),
      );
      expect(mockSetIsBiometricsEnabled).not.toHaveBeenCalled();
    });

    it('still records biometrics when the prompt is passed, rather than always routing to the pin', async () => {
      biometrics().readSensorAvailability.mockResolvedValue('available');
      biometrics().authenticate.mockImplementation((_description: string, onSuccess: () => void) =>
        onSuccess(),
      );

      const { getByTestId } = await renderScreen();

      await fireEvent.press(getByTestId('security-score-appLock'));

      await waitFor(() => expect(mockSetIsBiometricsEnabled).toHaveBeenCalledTimes(1));
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('the device toggles either action can reach', () => {
    const biometrics = () => jest.requireMock('@app/utils/biometricAuthentication').default;

    it('records biometrics once the OS prompt is passed', async () => {
      biometrics().readSensorAvailability.mockResolvedValue('available');
      biometrics().authenticate.mockImplementation((_description: string, onSuccess: () => void) =>
        onSuccess(),
      );

      const { getByTestId } = await renderScreen();

      await fireEvent(getByTestId('biometrics-switch'), 'valueChange', true);

      await waitFor(() => expect(mockSetIsBiometricsEnabled).toHaveBeenCalledTimes(1));
    });

    it('records nothing when the OS prompt is cancelled', async () => {
      biometrics().readSensorAvailability.mockResolvedValue('available');
      biometrics().authenticate.mockImplementation(
        (_description: string, _onSuccess: () => void, onFailure: () => void) => onFailure(),
      );

      const { getByTestId } = await renderScreen();

      await fireEvent(getByTestId('biometrics-switch'), 'valueChange', true);

      await waitFor(() => expect(biometrics().authenticate).toHaveBeenCalledTimes(1));
      /** Cancelling is not an error the user needs told about — they did it. */
      expect(mockSetIsBiometricsEnabled).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
      /** And it is not a reason to offer a pin either: the switch names
       *  biometrics, so the two entry points part ways on exactly this. */
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('turns biometrics back off from the switch', async () => {
      const { getByTestId } = await renderScreen();

      await fireEvent(getByTestId('biometrics-switch'), 'valueChange', false);

      await waitFor(() => expect(mockRemoveIsBiometricsEnabled).toHaveBeenCalledTimes(1));
      expect(biometrics().authenticate).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it('opens the set-pin screen from the pin switch', async () => {
      const { getByTestId } = await renderScreen();

      await fireEvent(getByTestId('pin-switch'), 'valueChange', true);

      expect(mockNavigate).toHaveBeenCalledWith('pin', {
        screenPurpose: PinScreenPurpose.SetPin,
      });
    });
  });

  /** The counterpart: the switch names biometrics, so it must still say why they
   *  cannot be turned on rather than quietly substituting a pin. */
  describe('the biometrics switch when biometrics cannot be used', () => {
    const biometrics = () => jest.requireMock('@app/utils/biometricAuthentication').default;

    const toastedMessage = () =>
      mockToastShow.mock.calls[0][0].message({
        SecurityScreen: {
          biometryNotAvailable: () => 'noSensor',
          biometryNotEnrolled: () => 'notEnrolled',
        },
      });

    it('explains a missing sensor instead of opening the set-pin screen', async () => {
      biometrics().readSensorAvailability.mockResolvedValue('unavailable');

      const { getByTestId } = await renderScreen();

      await fireEvent(getByTestId('biometrics-switch'), 'valueChange', true);

      await waitFor(() => expect(mockToastShow).toHaveBeenCalledTimes(1));
      expect(toastedMessage()).toBe('noSensor');
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('explains a missing enrolment instead of opening the set-pin screen', async () => {
      biometrics().readSensorAvailability.mockResolvedValue('notEnrolled');

      const { getByTestId } = await renderScreen();

      await fireEvent(getByTestId('biometrics-switch'), 'valueChange', true);

      await waitFor(() => expect(mockToastShow).toHaveBeenCalledTimes(1));
      expect(toastedMessage()).toBe('notEnrolled');
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  it('turns hide balance on in place from its Set row', async () => {
    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('security-score-hideBalance'));

    expect(mockUpdateState).toHaveBeenCalledTimes(1);
    expect(mockUpdateState.mock.calls[0][0](baseState)).toEqual(
      expect.objectContaining({ alwaysHideBalance: true }),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /** The signal reads the persisted setting, not the Apollo cache the screen
   *  stopped writing when the setting moved into PersistentState (#4124). */
  it('scores hide balance from the persisted setting', async () => {
    const { getByText } = await renderScreen({ ...baseState, alwaysHideBalance: true });

    expect(getByText('Security score 1/4')).toBeTruthy();
  });

  /** useFocusEffect lists its callback in its own deps, so a fresh closure per
   *  render re-subscribes the listener and re-reads the keystore every time. */
  it('hands useFocusEffect one callback across renders', async () => {
    const { rerender } = await renderScreen();
    await rerender(screenElement());

    const [first, ...rest] = focusCallbacks();

    expect(rest.length).toBeGreaterThan(0);
    expect(rest.every((callback) => callback === first)).toBe(true);
  });

  it('scores app lock from the keystore state the focus effect reads', async () => {
    mockGetIsBiometricsEnabled.mockResolvedValueOnce(true);

    const { getByText } = await renderScreen();

    await act(async () => {
      focusCallbacks()[0]();
    });

    expect(getByText('Security score 1/4')).toBeTruthy();
  });

  it('keeps a completed backup signal tappable so the flow can be re-run (#3828)', async () => {
    mockBackupState.mockReturnValue({
      status: 'completed',
      method: 'cloud',
      completedMethods: ['cloud'],
    });

    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('security-score-cloudBackup'));

    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialCloudBackup');
  });
});

describe('SecurityScreen — always hide balance', () => {
  beforeEach(applyDefaultMocks);

  it('reflects the stored setting', async () => {
    const { getByTestId } = await renderScreen({ ...baseState, alwaysHideBalance: true });

    expect(hideBalanceChecked(getByTestId('always-hide-balance-switch'))).toBe(true);
  });

  it('is off when nothing is stored', async () => {
    const { getByTestId } = await renderScreen();

    expect(hideBalanceChecked(getByTestId('always-hide-balance-switch'))).toBe(false);
  });

  it('persists the setting and follows the stored value, not a local copy', async () => {
    const { getByTestId } = await renderScreen();

    await fireEvent(getByTestId('always-hide-balance-switch'), 'pressIn');

    expect(mockUpdateState).toHaveBeenCalledTimes(1);
    expect(mockUpdateState.mock.calls[0][0](baseState)).toEqual(
      expect.objectContaining({ alwaysHideBalance: true }),
    );
    expect(hideBalanceChecked(getByTestId('always-hide-balance-switch'))).toBe(true);
  });

  it('turns the setting back off', async () => {
    const { getByTestId } = await renderScreen({ ...baseState, alwaysHideBalance: true });

    await fireEvent(getByTestId('always-hide-balance-switch'), 'pressIn');

    expect(mockUpdateState.mock.calls[0][0](baseState)).toEqual(
      expect.objectContaining({ alwaysHideBalance: false }),
    );
    expect(hideBalanceChecked(getByTestId('always-hide-balance-switch'))).toBe(false);
  });
});

describe('SecurityScreen — turning the PIN off', () => {
  beforeEach(applyDefaultMocks);

  const renderWithPinOn = async () => {
    mockGetIsPinEnabled.mockResolvedValue(true);
    const rendered = await renderScreen();

    await act(async () => {
      for (const callback of focusCallbacks()) {
        callback();
      }
    });

    return rendered;
  };

  it('clears the attempt budget along with the PIN', async () => {
    // Otherwise a lock outlives the PIN that produced it and greets the next
    // PIN the user sets.
    const { getByTestId } = await renderWithPinOn();

    await act(async () => {
      await fireEvent(getByTestId('pin-switch'), 'pressIn');
    });

    expect(mockRemovePin).toHaveBeenCalledTimes(1);
    expect(mockClearPinFailureState).toHaveBeenCalledTimes(1);
  });

  it('leaves the attempt budget in place when the PIN itself could not be removed', async () => {
    mockRemovePin.mockResolvedValue(false);
    const { getByTestId } = await renderWithPinOn();

    await act(async () => {
      await fireEvent(getByTestId('pin-switch'), 'pressIn');
    });

    expect(mockClearPinFailureState).not.toHaveBeenCalled();
  });
});

describe('SecurityScreen — biometrics switch', () => {
  beforeEach(() => {
    applyDefaultMocks();
    const BiometricWrapper = jest.requireMock('@app/utils/biometricAuthentication').default;
    BiometricWrapper.readSensorAvailability.mockResolvedValue('unavailable');
    mockSetIsBiometricsEnabled.mockResolvedValue(true);
    mockRemoveIsBiometricsEnabled.mockResolvedValue(true);
  });

  const biometricWrapper = () => jest.requireMock('@app/utils/biometricAuthentication').default;

  /** The biometric row is the first switch on the screen and carries no testID. */
  const biometricSwitch = (
    getAllByRole: Awaited<ReturnType<typeof renderScreen>>['getAllByRole'],
  ) => getAllByRole('switch')[0];

  const toastMessage = () => {
    const [{ message }] = mockToastShow.mock.calls[0];
    return message({
      SecurityScreen: {
        biometryNotAvailable: () => 'Biometry not available',
        biometryNotEnrolled: () => 'Biometry not enrolled',
      },
    });
  };

  it('authenticates with the set-up prompt and turns biometrics on when the keystore saves it', async () => {
    biometricWrapper().readSensorAvailability.mockResolvedValue('available');
    const { getAllByRole } = await renderScreen();

    await act(async () => {
      await fireEvent(biometricSwitch(getAllByRole), 'pressIn');
    });

    const [description, onSuccess, onFailure] = biometricWrapper().authenticate.mock.calls[0];
    expect(description).toBe('Set up authentication');

    await act(async () => {
      await onSuccess();
    });

    expect(mockSetIsBiometricsEnabled).toHaveBeenCalledTimes(1);
    expect(biometricSwitch(getAllByRole).props.accessibilityState.checked).toBe(true);
    expect(onFailure()).toBeUndefined();
  });

  it('keeps biometrics off when the keystore does not save the setting', async () => {
    biometricWrapper().readSensorAvailability.mockResolvedValue('available');
    mockSetIsBiometricsEnabled.mockResolvedValue(false);
    const { getAllByRole } = await renderScreen();

    await act(async () => {
      await fireEvent(biometricSwitch(getAllByRole), 'pressIn');
    });
    const [, onSuccess] = biometricWrapper().authenticate.mock.calls[0];
    await act(async () => {
      await onSuccess();
    });

    expect(biometricSwitch(getAllByRole).props.accessibilityState.checked).toBe(false);
  });

  it('tells the user biometry is unavailable when the sensor is missing', async () => {
    const { getAllByRole } = await renderScreen();

    await act(async () => {
      await fireEvent(biometricSwitch(getAllByRole), 'pressIn');
    });

    expect(biometricWrapper().authenticate).not.toHaveBeenCalled();
    expect(mockToastShow).toHaveBeenCalledTimes(1);
    expect(toastMessage()).toBe('Biometry not available');
  });

  it('tells the user biometry is not enrolled when the sensor has no enrolment', async () => {
    biometricWrapper().readSensorAvailability.mockResolvedValue('notEnrolled');
    const { getAllByRole } = await renderScreen();

    await act(async () => {
      await fireEvent(biometricSwitch(getAllByRole), 'pressIn');
    });

    expect(mockToastShow).toHaveBeenCalledTimes(1);
    expect(toastMessage()).toBe('Biometry not enrolled');
  });

  const renderWithBiometricsOn = async () => {
    mockGetIsBiometricsEnabled.mockResolvedValue(true);
    const rendered = await renderScreen();
    await act(async () => {
      focusCallbacks()[0]();
    });
    return rendered;
  };

  it('turns biometrics off when the keystore removes the setting', async () => {
    const { getAllByRole } = await renderWithBiometricsOn();
    expect(biometricSwitch(getAllByRole).props.accessibilityState.checked).toBe(true);

    await act(async () => {
      await fireEvent(biometricSwitch(getAllByRole), 'pressIn');
    });

    expect(mockRemoveIsBiometricsEnabled).toHaveBeenCalledTimes(1);
    expect(biometricSwitch(getAllByRole).props.accessibilityState.checked).toBe(false);
  });

  it('leaves biometrics on when the keystore cannot remove the setting', async () => {
    mockRemoveIsBiometricsEnabled.mockResolvedValue(false);
    const { getAllByRole } = await renderWithBiometricsOn();

    await act(async () => {
      await fireEvent(biometricSwitch(getAllByRole), 'pressIn');
    });

    expect(biometricSwitch(getAllByRole).props.accessibilityState.checked).toBe(true);
  });
});

describe('SecurityScreen — turning the PIN on', () => {
  beforeEach(applyDefaultMocks);

  it('sends the user to set a PIN', async () => {
    const { getByTestId } = await renderScreen();

    await act(async () => {
      await fireEvent(getByTestId('pin-switch'), 'pressIn');
    });

    expect(mockNavigate).toHaveBeenCalledWith('pin', { screenPurpose: 'SetPin' });
    expect(mockRemovePin).not.toHaveBeenCalled();
  });
});

describe('SecurityScreen — without an active account', () => {
  beforeEach(applyDefaultMocks);

  it('hides the security score card when no mode contributes signals', async () => {
    mockActiveAccount.mockReturnValue(undefined);

    const { queryByTestId, getByText } = await renderScreen();

    expect(queryByTestId('security-score-card')).toBeNull();
    expect(getByText('Biometric')).toBeTruthy();
  });
});

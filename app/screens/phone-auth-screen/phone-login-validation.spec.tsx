import { setDevScenario } from '@app/config/dev-scenario';
import { PhoneCodeChannelType } from '@app/graphql/generated';
import { AccountLevel, LevelContextProvider } from '@app/graphql/level-context';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { PhoneValidationStackParamList } from '@app/navigation/stack-param-lists';
import { PhoneLoginInitiateType } from '@app/screens/phone-auth-screen/phone-login-initiate-type';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    replace: mockReplace,
    goBack: mockGoBack,
  }),
}));

const mockSaveProfile = jest.fn();
let mockAppConfig: { blinkInstance: { id: string } } | undefined;
jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: mockAppConfig }),
  useSaveSessionProfile: () => ({ saveProfile: mockSaveProfile }),
}));

const mockUserLogin = jest.fn();
const mockUserLoginUpgrade = jest.fn();
const mockUseUserLoginMutation = jest.fn();
const mockUseUserLoginUpgradeMutation = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserLoginMutation: (options: unknown) => {
    mockUseUserLoginMutation(options);
    return [mockUserLogin];
  },
  useUserLoginUpgradeMutation: (options: unknown) => {
    mockUseUserLoginUpgradeMutation(options);
    return [mockUserLoginUpgrade];
  },
}));

const mockLogUpgradeLoginAttempt = jest.fn();
const mockLogUpgradeLoginSuccess = jest.fn();
const mockLogValidateAuthCodeFailure = jest.fn();
jest.mock('@app/utils/analytics', () => ({
  logUpgradeLoginAttempt: () => mockLogUpgradeLoginAttempt(),
  logUpgradeLoginSuccess: () => mockLogUpgradeLoginSuccess(),
  logValidateAuthCodeFailure: (args: unknown) => mockLogValidateAuthCodeFailure(args),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

/** The screen only reads the channel names from request-phone-code-login, but importing it
 *  pulls in app-check (a native module no test has) and the location lookup, which warns
 *  about missing API keys. */
jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: undefined, loading: false }),
}));

// The gesture-handler ScrollView sets state on a timer after mount, which only adds act() noise here
jest.mock('react-native-gesture-handler', () => ({
  ScrollView: jest.requireActual('react-native').ScrollView,
}));

const mockLogLogin = jest.fn();
jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', () => ({
    logLogin: mockLogLogin,
  })),
);

import { PhoneLoginValidationScreen } from '@app/screens/phone-auth-screen/phone-login-validation';

loadLocale('en');

const PHONE = '+50370000000';

const ERRORS = {
  invalidCode: 'Error logging in. Did you use the right code?',
  tooManyAttempts: 'Too many attempts. Please try again later.',
  ipNotAllowed:
    'This IP is from an unsupported country and accounts may not be created from it. If you are in a supported country but using a VPN, try deactivating it.',
  phoneNotAllowed: 'Accounts may not be created from this phone number.',
  existingAccount:
    'This phone account already exists. Please log out of your trial account and then log in with your phone number.',
  generic: 'There was an error.\nPlease try again later.',
};

const otherChannelHint = (channel: string, other: string) =>
  `You selected to receive the code via ${channel}. You can try receiving via ${other} instead`;

const makeRoute = (
  params: Partial<PhoneValidationStackParamList['phoneLoginValidate']> = {},
): RouteProp<PhoneValidationStackParamList, 'phoneLoginValidate'> => ({
  key: 'phoneLoginValidate',
  name: 'phoneLoginValidate',
  params: {
    phone: PHONE,
    channel: PhoneCodeChannelType.Sms,
    type: PhoneLoginInitiateType.Login,
    ...params,
  },
});

const levelValue = (currentLevel: AccountLevel) => ({
  isAtLeastLevelZero: currentLevel !== AccountLevel.NonAuth,
  isAtLeastLevelOne: false,
  isAtLeastLevelTwo: false,
  isAtLeastLevelThree: false,
  currentLevel,
});

const renderScreen = async ({
  level = AccountLevel.NonAuth,
  params,
}: {
  level?: AccountLevel;
  params?: Partial<PhoneValidationStackParamList['phoneLoginValidate']>;
} = {}) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <LevelContextProvider value={levelValue(level)}>
          <PhoneLoginValidationScreen route={makeRoute(params)} />
        </LevelContextProvider>
      </TypesafeI18n>
    </ThemeProvider>,
  );

const typeCode = async (code: string) => {
  await act(async () => {
    await fireEvent.changeText(screen.getByTestId('oneTimeCode'), code);
  });
};

const codeValue = () => screen.getByTestId('oneTimeCode').props.value;

describe('PhoneLoginValidationScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAppConfig = undefined;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('initial render', () => {
    it('shows the header naming the channel and phone, and a 2:30 resend countdown', async () => {
      await renderScreen();

      expect(
        screen.getByText(
          `To confirm your phone number, enter the code we just sent you by SMS on ${PHONE}`,
        ),
      ).toBeTruthy();
      expect(screen.getByText('Send Again 02:30')).toBeTruthy();
      expect(codeValue()).toBe('');
      expect(screen.getByPlaceholderText('000000')).toBeTruthy();
    });

    it('names the WhatsApp channel in the header when the code went by WhatsApp', async () => {
      await renderScreen({ params: { channel: PhoneCodeChannelType.Whatsapp } });

      expect(
        screen.getByText(
          `To confirm your phone number, enter the code we just sent you by WhatsApp on ${PHONE}`,
        ),
      ).toBeTruthy();
    });

    it('asks both login mutations not to touch the cache', async () => {
      await renderScreen();

      expect(mockUseUserLoginMutation).toHaveBeenCalledWith({ fetchPolicy: 'no-cache' });
      expect(mockUseUserLoginUpgradeMutation).toHaveBeenCalledWith({
        fetchPolicy: 'no-cache',
      });
    });
  });

  describe('typing the code', () => {
    it('keeps a partial code without sending it', async () => {
      await renderScreen();

      await typeCode('123');

      expect(codeValue()).toBe('123');
      expect(mockUserLogin).not.toHaveBeenCalled();
      expect(mockUserLoginUpgrade).not.toHaveBeenCalled();
    });

    it('ignores input longer than six digits', async () => {
      await renderScreen();

      await typeCode('12');
      await typeCode('1234567');

      expect(codeValue()).toBe('12');
      expect(mockUserLogin).not.toHaveBeenCalled();
    });

    it('clears a previous error as soon as the user types again', async () => {
      mockUserLogin.mockResolvedValue({
        data: { userLogin: { errors: [{ code: 'PHONE_CODE_ERROR', message: 'bad' }] } },
      });
      await renderScreen();

      await typeCode('111111');
      expect(screen.getByText(ERRORS.invalidCode)).toBeTruthy();

      await typeCode('1');

      expect(screen.queryByText(ERRORS.invalidCode)).toBeNull();
    });
  });

  describe('login flow (not a level zero account)', () => {
    it('sends the six digit code with the phone number', async () => {
      mockUserLogin.mockResolvedValue({ data: { userLogin: { authToken: 'tok' } } });
      await renderScreen();

      await typeCode('123456');

      expect(mockUserLogin).toHaveBeenCalledWith({
        variables: { input: { phone: PHONE, code: '123456' } },
      });
      expect(mockUserLoginUpgrade).not.toHaveBeenCalled();
      expect(mockLogUpgradeLoginAttempt).not.toHaveBeenCalled();
    });

    it('saves the session, logs the login and replaces the stack with Primary', async () => {
      mockUserLogin.mockResolvedValue({
        data: { userLogin: { authToken: 'tok', totpRequired: false } },
      });
      await renderScreen();

      await typeCode('123456');

      expect(mockLogLogin).toHaveBeenCalledWith({ method: 'phone' });
      expect(mockSaveProfile).toHaveBeenCalledWith('tok');
      expect(mockReplace).toHaveBeenCalledWith('Primary');
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('goes to TOTP validation without saving the session when two-factor is on', async () => {
      mockUserLogin.mockResolvedValue({
        data: { userLogin: { authToken: 'tok', totpRequired: true } },
      });
      await renderScreen();

      await typeCode('123456');

      expect(mockNavigate).toHaveBeenCalledWith('totpLoginValidate', { authToken: 'tok' });
      expect(mockSaveProfile).not.toHaveBeenCalled();
      expect(mockLogLogin).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('shows a spinner and ignores further codes while the result is loading', async () => {
      let resolveLogin: (value: unknown) => void = () => {};
      mockUserLogin.mockReturnValue(
        new Promise((resolve) => {
          resolveLogin = resolve;
        }),
      );
      await renderScreen();

      await typeCode('123456');

      expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(
        1,
      );
      expect(screen.queryByText(/Send Again/)).toBeNull();

      await typeCode('654321');

      expect(codeValue()).toBe('654321');
      expect(mockUserLogin).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveLogin({ data: { userLogin: { authToken: 'tok' } } });
      });

      expect(mockReplace).toHaveBeenCalledWith('Primary');
    });

    it('shows the invalid code error, clears the code and offers another channel', async () => {
      mockUserLogin.mockResolvedValue({
        data: {
          userLogin: {
            authToken: null,
            errors: [{ code: 'PHONE_CODE_ERROR', message: 'x' }],
          },
        },
      });
      await renderScreen();

      await typeCode('123456');

      expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({
        error: 'InvalidCode',
      });
      expect(screen.getByText(ERRORS.invalidCode)).toBeTruthy();
      expect(screen.getByText(otherChannelHint('SMS', 'WhatsApp'))).toBeTruthy();
      expect(codeValue()).toBe('');
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('suggests SMS as the other channel when the code went by WhatsApp', async () => {
      mockUserLogin.mockResolvedValue({
        data: { userLogin: { errors: [{ code: 'PHONE_CODE_ERROR', message: 'x' }] } },
      });
      await renderScreen({ params: { channel: PhoneCodeChannelType.Whatsapp } });

      await typeCode('123456');

      expect(screen.getByText(otherChannelHint('WhatsApp', 'SMS'))).toBeTruthy();
    });

    it.each([
      ['TOO_MANY_REQUEST', 'TooManyAttempts', ERRORS.tooManyAttempts],
      ['PHONE_NOT_ALLOWED_TO_ONBOARD_ERROR', 'PhoneNotAllowed', ERRORS.phoneNotAllowed],
      ['IP_NOT_ALLOWED_TO_ONBOARD_ERROR', 'IpNotAllowed', ERRORS.ipNotAllowed],
    ])('maps the %s error code to %s', async (code, type, message) => {
      mockUserLogin.mockResolvedValue({
        data: { userLogin: { errors: [{ code, message: 'server text' }] } },
      });
      await renderScreen();

      await typeCode('123456');

      expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({ error: type });
      expect(screen.getByText(message)).toBeTruthy();
      expect(screen.getByText(otherChannelHint('SMS', 'WhatsApp'))).toBeTruthy();
    });

    it('refuses the code as from an unsupported IP under that developer scenario, without asking the server', async () => {
      setDevScenario('onboarding:phone-ip-not-allowed');
      await renderScreen();

      await typeCode('123456');
      setDevScenario(null);

      expect(screen.getByText(ERRORS.ipNotAllowed)).toBeTruthy();
      expect(mockUserLogin).not.toHaveBeenCalled();
      expect(mockUserLoginUpgrade).not.toHaveBeenCalled();
    });

    it('prefers the invalid code error when several codes come back together', async () => {
      mockUserLogin.mockResolvedValue({
        data: {
          userLogin: {
            errors: [
              { code: 'TOO_MANY_REQUEST', message: 'a' },
              { code: 'PHONE_CODE_ERROR', message: 'b' },
            ],
          },
        },
      });
      await renderScreen();

      await typeCode('123456');

      expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({
        error: 'InvalidCode',
      });
    });

    it('shows the generic error with the first server message for an unknown code', async () => {
      mockUserLogin.mockResolvedValue({
        data: {
          userLogin: {
            errors: [
              { code: 'SOMETHING_ELSE', message: 'first message' },
              { code: null, message: 'second message' },
            ],
          },
        },
      });
      await renderScreen();

      await typeCode('123456');

      expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({
        error: 'UnknownError',
      });
      expect(screen.getByText(`${ERRORS.generic} Error Message: first message`)).toBeTruthy();
    });

    it('shows the bare generic error when the server sends neither a token nor errors', async () => {
      mockUserLogin.mockResolvedValue({ data: { userLogin: { authToken: null } } });
      await renderScreen();

      await typeCode('123456');

      expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({
        error: 'UnknownError',
      });
      expect(screen.getByText(ERRORS.generic)).toBeTruthy();
    });

    it('shows the bare generic error when the server returns an empty errors list', async () => {
      mockUserLogin.mockResolvedValue({ data: { userLogin: { errors: [] } } });
      await renderScreen();

      await typeCode('123456');

      expect(screen.getByText(ERRORS.generic)).toBeTruthy();
    });

    it('treats a response without data as an unknown error', async () => {
      mockUserLogin.mockResolvedValue({ data: undefined });
      await renderScreen();

      await typeCode('123456');

      expect(screen.getByText(ERRORS.generic)).toBeTruthy();
      expect(mockSaveProfile).not.toHaveBeenCalled();
    });

    it('reports a thrown Error and shows the generic error', async () => {
      const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});
      const failure = new Error('network down');
      mockUserLogin.mockRejectedValue(failure);
      await renderScreen();

      await typeCode('123456');

      expect(mockReportError).toHaveBeenCalledWith('phone-login-validation', failure);
      expect(debugSpy).toHaveBeenCalledWith({ err: failure });
      expect(screen.getByText(ERRORS.generic)).toBeTruthy();
      expect(codeValue()).toBe('');
      // the analytics failure event is only logged for server errors, not thrown ones
      expect(mockLogValidateAuthCodeFailure).not.toHaveBeenCalled();
      debugSpy.mockRestore();
    });

    it('shows the generic error without reporting when something other than an Error is thrown', async () => {
      mockUserLogin.mockRejectedValue('plain string');
      await renderScreen();

      await typeCode('123456');

      expect(mockReportError).not.toHaveBeenCalled();
      expect(screen.getByText(ERRORS.generic)).toBeTruthy();
    });

    it('goes back to request a new code when Send Again is pressed', async () => {
      mockUserLogin.mockResolvedValue({
        data: { userLogin: { errors: [{ code: 'PHONE_CODE_ERROR', message: 'x' }] } },
      });
      await renderScreen();
      await typeCode('123456');

      await fireEvent.press(screen.getByText('Send Again'));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('upgrade flow (level zero account)', () => {
    it('sends the code through the upgrade mutation and logs the attempt', async () => {
      mockUserLoginUpgrade.mockResolvedValue({
        data: { userLoginUpgrade: { success: true, authToken: 'upgraded' } },
      });
      await renderScreen({ level: AccountLevel.Zero });

      await typeCode('123456');

      expect(mockLogUpgradeLoginAttempt).toHaveBeenCalledTimes(1);
      expect(mockUserLoginUpgrade).toHaveBeenCalledWith({
        variables: { input: { phone: PHONE, code: '123456' } },
      });
      expect(mockUserLogin).not.toHaveBeenCalled();
    });

    it('saves the new token and replaces the stack with Primary on success', async () => {
      mockUserLoginUpgrade.mockResolvedValue({
        data: { userLoginUpgrade: { success: true, authToken: 'upgraded' } },
      });
      await renderScreen({ level: AccountLevel.Zero });

      await typeCode('123456');

      expect(mockLogUpgradeLoginSuccess).toHaveBeenCalledTimes(1);
      expect(mockSaveProfile).toHaveBeenCalledWith('upgraded');
      expect(mockReplace).toHaveBeenCalledWith('Primary');
      expect(mockLogLogin).not.toHaveBeenCalled();
    });

    it('does not save a session when the upgrade succeeds without a token', async () => {
      mockUserLoginUpgrade.mockResolvedValue({
        data: { userLoginUpgrade: { success: true, authToken: null } },
      });
      await renderScreen({ level: AccountLevel.Zero });

      await typeCode('123456');

      expect(mockSaveProfile).not.toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith('Primary');
    });

    it('continues onboarding at the level one welcome screen when onboarding', async () => {
      mockUserLoginUpgrade.mockResolvedValue({
        data: { userLoginUpgrade: { success: true, authToken: 'upgraded' } },
      });
      await renderScreen({ level: AccountLevel.Zero, params: { onboarding: true } });

      await typeCode('123456');

      expect(mockSaveProfile).toHaveBeenCalledWith('upgraded');
      expect(mockReplace).toHaveBeenCalledWith('onboarding', {
        screen: 'welcomeLevel1',
        params: { onboarding: true },
      });
      expect(mockReplace).not.toHaveBeenCalledWith('Primary');
    });

    it.each([
      ['PHONE_ACCOUNT_ALREADY_EXISTS_ERROR'],
      ['PHONE_ACCOUNT_ALREADY_EXISTS_NEED_TO_SWEEP_FUNDS_ERROR'],
    ])(
      'explains the account already exists for %s and hides the other channel hint',
      async (code) => {
        mockUserLoginUpgrade.mockResolvedValue({
          data: {
            userLoginUpgrade: { success: false, errors: [{ code, message: 'x' }] },
          },
        });
        await renderScreen({ level: AccountLevel.Zero });

        await typeCode('123456');

        expect(mockLogUpgradeLoginSuccess).not.toHaveBeenCalled();
        expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({
          error: 'CannotUpgradeToExistingAccount',
        });
        expect(screen.getByText(ERRORS.existingAccount)).toBeTruthy();
        expect(screen.queryByText(/You selected to receive the code via/)).toBeNull();
        expect(screen.getByText('Send Again')).toBeTruthy();
      },
    );

    it('treats an upgrade response without data as an unknown error', async () => {
      mockUserLoginUpgrade.mockResolvedValue({ data: null });
      await renderScreen({ level: AccountLevel.Zero });

      await typeCode('123456');

      expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({
        error: 'UnknownError',
      });
      expect(screen.getByText(ERRORS.generic)).toBeTruthy();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe('local development instance', () => {
    it('submits 000000 on its own when the app points at a Local instance', async () => {
      mockAppConfig = { blinkInstance: { id: 'Local' } };
      mockUserLogin.mockResolvedValue({ data: { userLogin: { authToken: 'dev' } } });
      await renderScreen();

      await act(async () => {});

      expect(mockUserLogin).toHaveBeenCalledWith({
        variables: { input: { phone: PHONE, code: '000000' } },
      });
      expect(mockReplace).toHaveBeenCalledWith('Primary');
    });

    it("waits for the user's code on any other instance", async () => {
      mockAppConfig = { blinkInstance: { id: 'Main' } };
      await renderScreen();

      await act(async () => {});

      expect(mockUserLogin).not.toHaveBeenCalled();
      expect(codeValue()).toBe('');
    });
  });

  describe('resend countdown', () => {
    it('counts down one second at a time', async () => {
      jest.useFakeTimers();
      await renderScreen();

      await act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(screen.getByText('Send Again 02:29')).toBeTruthy();

      await act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(screen.getByText('Send Again 02:28')).toBeTruthy();
    });

    it('offers Send Again and the other channel, without an error, once time runs out', async () => {
      jest.useFakeTimers();
      await renderScreen();

      for (let i = 0; i < 151; i += 1) {
        await act(() => {
          jest.advanceTimersByTime(1000);
        });
      }

      expect(screen.queryByText(/Send Again \d/)).toBeNull();
      expect(screen.getByText('Send Again')).toBeTruthy();
      expect(screen.getByText(otherChannelHint('SMS', 'WhatsApp'))).toBeTruthy();
      expect(screen.queryByText(ERRORS.generic)).toBeNull();
    });

    it('keeps the spinner when time runs out while a code is still being checked', async () => {
      jest.useFakeTimers();
      mockUserLogin.mockReturnValue(new Promise(() => {}));
      await renderScreen();

      await typeCode('123456');
      for (let i = 0; i < 152; i += 1) {
        await act(() => {
          jest.advanceTimersByTime(1000);
        });
      }

      expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(
        1,
      );
      expect(screen.queryByText('Send Again')).toBeNull();
    });
  });
});

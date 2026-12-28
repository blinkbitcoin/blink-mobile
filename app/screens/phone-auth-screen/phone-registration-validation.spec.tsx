import { PhoneCodeChannelType } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { PhoneRegistrationValidateScreen } from '@app/screens/phone-auth-screen/phone-registration-validation';
import type { PhoneLoginChannel } from '@app/screens/phone-auth-screen/request-phone-code-login';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockPhoneValidate = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserPhoneRegistrationValidateMutation: () => [mockPhoneValidate],
}));

const mockUpdateCurrentProfile = jest.fn();
jest.mock('@app/hooks/use-save-session-profile', () => ({
  useSaveSessionProfile: () => ({ updateCurrentProfile: mockUpdateCurrentProfile }),
}));

const mockLogAddPhoneAttempt = jest.fn();
const mockLogValidateAuthCodeFailure = jest.fn();
jest.mock('@app/utils/analytics', () => ({
  logAddPhoneAttempt: () => mockLogAddPhoneAttempt(),
  logValidateAuthCodeFailure: (args: unknown) => mockLogValidateAuthCodeFailure(args),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

/** The screen only reads the channel-name map from the login hook's module; the hook's
 *  own native dependencies (App Check, device location) are stubbed so it can load. */
jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: undefined, loading: false }),
}));

const mockPop = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ pop: mockPop, goBack: mockGoBack }),
}));

const PHONE = '+50370000000';
const CODE_INPUT = '000000';

loadLocale('en');
const LL = i18nObject('en');
const V = LL.PhoneLoginValidationScreen;

const INVALID_CODE = V.errorLoggingIn();
const TOO_MANY = V.errorTooManyAttempts();
const PHONE_NOT_ALLOWED = V.errorPhoneNotAllowed();
const IP_NOT_ALLOWED = V.errorIpNotAllowed();
const ALREADY_EXISTS = V.errorCannotUpgradeToExistingAccount();
const GENERIC = LL.errors.generic();
const SEND_AGAIN = V.sendAgain();
const header = (channel: string) => V.header({ channel, phoneNumber: PHONE });
const otherChannel = (channel: string, other: string) => V.sendViaOtherChannel({ channel, other });

const ROUTE = (channel: PhoneLoginChannel) =>
  ({
    key: 'phoneRegistrationValidate',
    name: 'phoneRegistrationValidate',
    params: { phone: PHONE, channel },
  }) as const;

const renderScreen = async (channel: PhoneLoginChannel = PhoneCodeChannelType.Sms) => {
  const view = await render(
    <ContextForScreen>
      <PhoneRegistrationValidateScreen route={ROUTE(channel)} />
    </ContextForScreen>,
  );
  await flushEffects();
  return view;
};

const typeCode = async (code: string) => {
  await act(async () => {
    await fireEvent.changeText(screen.getByPlaceholderText(CODE_INPUT), code);
  });
  await flushEffects();
};

/** Host spinners on screen (the removed type query threw on more than one). */
const spinners = () => screen.container.queryAll((node) => node.type === 'ActivityIndicator');

const resolveWithErrors = (errors: { code?: string | null; message: string }[]) =>
  mockPhoneValidate.mockResolvedValue({
    data: { userPhoneRegistrationValidate: { errors, me: null } },
  });

describe('PhoneRegistrationValidateScreen', () => {
  let consoleError: jest.SpyInstance;
  let consoleDebug: jest.SpyInstance;
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUpdateCurrentProfile.mockResolvedValue(undefined);
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    consoleDebug = jest.spyOn(console, 'debug').mockImplementation(() => {});
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
    consoleDebug.mockRestore();
    alertSpy.mockRestore();
    jest.useRealTimers();
  });

  it('asks for the code sent to the phone and shows the resend countdown', async () => {
    await renderScreen();

    expect(screen.getByText(header('SMS'))).toBeTruthy();
    expect(screen.getByText(`${SEND_AGAIN} 02:30`)).toBeTruthy();
    expect(screen.getByPlaceholderText(CODE_INPUT).props.value).toBe('');
  });

  it('does not submit until six digits are typed and ignores a seventh', async () => {
    await renderScreen();

    await typeCode('12345');
    expect(screen.getByPlaceholderText(CODE_INPUT).props.value).toBe('12345');
    expect(mockPhoneValidate).not.toHaveBeenCalled();

    await typeCode('1234567');
    expect(screen.getByPlaceholderText(CODE_INPUT).props.value).toBe('12345');
    expect(mockPhoneValidate).not.toHaveBeenCalled();
  });

  it('confirms the phone, refreshes the profile and pops two screens on OK', async () => {
    resolveWithErrors([]);
    await renderScreen();

    await typeCode('123456');

    expect(mockLogAddPhoneAttempt).toHaveBeenCalledTimes(1);
    expect(mockPhoneValidate).toHaveBeenCalledWith({
      variables: { input: { phone: PHONE, code: '123456' } },
    });
    expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      LL.PhoneRegistrationValidateScreen.successTitle(),
      undefined,
      [expect.objectContaining({ text: LL.common.ok() })],
    );

    // Success renders no extra content: neither the countdown nor the spinner.
    expect(screen.queryByText(new RegExp(`^${SEND_AGAIN}`))).toBeNull();

    const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
    buttons[0].onPress?.();
    expect(mockPop).toHaveBeenCalledWith(2);
  });

  it('treats a response without data as success', async () => {
    mockPhoneValidate.mockResolvedValue({ data: undefined });
    await renderScreen();

    await typeCode('123456');

    expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it('treats a null errors list as success', async () => {
    mockPhoneValidate.mockResolvedValue({
      data: { userPhoneRegistrationValidate: { errors: null, me: null } },
    });
    await renderScreen();

    await typeCode('123456');

    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['PHONE_CODE_ERROR', 'InvalidCode', INVALID_CODE],
    ['TOO_MANY_REQUEST', 'TooManyAttempts', TOO_MANY],
    ['PHONE_NOT_ALLOWED_TO_ONBOARD_ERROR', 'PhoneNotAllowed', PHONE_NOT_ALLOWED],
    ['IP_NOT_ALLOWED_TO_ONBOARD_ERROR', 'IpNotAllowed', IP_NOT_ALLOWED],
    ['PHONE_ACCOUNT_ALREADY_EXISTS_ERROR', 'CannotUpgradeToExistingAccount', ALREADY_EXISTS],
    [
      'PHONE_ACCOUNT_ALREADY_EXISTS_NEED_TO_SWEEP_FUNDS_ERROR',
      'CannotUpgradeToExistingAccount',
      ALREADY_EXISTS,
    ],
  ])('maps the %s error code to its message', async (code, type, message) => {
    resolveWithErrors([{ code, message: 'server says no' }]);
    await renderScreen();

    await typeCode('123456');

    expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({ error: type });
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByPlaceholderText(CODE_INPUT).props.value).toBe('');
    expect(mockUpdateCurrentProfile).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('clears the shown error as soon as the user types again', async () => {
    resolveWithErrors([{ code: 'PHONE_CODE_ERROR', message: 'wrong' }]);
    await renderScreen();

    await typeCode('123456');
    expect(screen.getByText(INVALID_CODE)).toBeTruthy();

    await typeCode('1');

    expect(screen.queryByText(INVALID_CODE)).toBeNull();
    expect(screen.getByPlaceholderText(CODE_INPUT).props.value).toBe('1');
    expect(screen.getByText(SEND_AGAIN)).toBeTruthy();
    expect(mockPhoneValidate).toHaveBeenCalledTimes(1);
  });

  it('picks the invalid-code error over the others when several come back', async () => {
    resolveWithErrors([
      { code: 'TOO_MANY_REQUEST', message: 'slow down' },
      { code: 'PHONE_CODE_ERROR', message: 'wrong' },
    ]);
    await renderScreen();

    await typeCode('123456');

    expect(screen.getByText(INVALID_CODE)).toBeTruthy();
    expect(screen.queryByText(TOO_MANY)).toBeNull();
  });

  it("shows an unknown error with the server's first message appended", async () => {
    resolveWithErrors([
      { code: 'SOMETHING_ELSE', message: 'first problem' },
      { code: null, message: 'second problem' },
    ]);
    await renderScreen();

    await typeCode('123456');

    expect(mockLogValidateAuthCodeFailure).toHaveBeenCalledWith({ error: 'UnknownError' });
    expect(screen.getByText(`${GENERIC}: first problem`)).toBeTruthy();
  });

  it('shows the bare generic error when the unknown error has an empty message', async () => {
    resolveWithErrors([{ message: '' }]);
    await renderScreen();

    await typeCode('123456');

    expect(screen.getByText(GENERIC)).toBeTruthy();
  });

  it('offers WhatsApp instead of SMS after a failure, and sends the user back to resend', async () => {
    resolveWithErrors([{ code: 'PHONE_CODE_ERROR', message: 'wrong' }]);
    await renderScreen(PhoneCodeChannelType.Sms);

    await typeCode('123456');

    expect(screen.getByText(otherChannel('SMS', 'WhatsApp'))).toBeTruthy();

    await fireEvent.press(screen.getByText(SEND_AGAIN));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('offers SMS instead of WhatsApp when the code went by WhatsApp', async () => {
    resolveWithErrors([{ code: 'PHONE_CODE_ERROR', message: 'wrong' }]);
    await renderScreen(PhoneCodeChannelType.Whatsapp);

    expect(screen.getByText(header('WhatsApp'))).toBeTruthy();

    await typeCode('123456');

    expect(screen.getByText(otherChannel('WhatsApp', 'SMS'))).toBeTruthy();
  });

  it('reports a thrown Error and shows the generic error', async () => {
    const failure = new Error('network down');
    mockPhoneValidate.mockRejectedValue(failure);
    await renderScreen();

    await typeCode('123456');

    expect(mockReportError).toHaveBeenCalledWith('phone-registration-validation', failure);
    expect(screen.getByText(GENERIC)).toBeTruthy();
    expect(screen.getByPlaceholderText(CODE_INPUT).props.value).toBe('');
    expect(mockLogValidateAuthCodeFailure).not.toHaveBeenCalled();
  });

  it('shows the generic error without reporting when something other than an Error is thrown', async () => {
    mockPhoneValidate.mockRejectedValue('not an error');
    await renderScreen();

    await typeCode('123456');

    expect(mockReportError).not.toHaveBeenCalled();
    expect(screen.getByText(GENERIC)).toBeTruthy();
  });

  // Looks off: the server already accepted the code, yet the user is told it failed.
  it('treats a failing profile refresh as an unknown error', async () => {
    resolveWithErrors([]);
    mockUpdateCurrentProfile.mockRejectedValue(new Error('profile failed'));
    await renderScreen();

    await typeCode('123456');

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByText(GENERIC)).toBeTruthy();
  });

  it('shows a spinner while validating and ignores another code until it settles', async () => {
    let resolveValidate: (value: unknown) => void = () => {};
    mockPhoneValidate.mockReturnValue(
      new Promise((resolve) => {
        resolveValidate = resolve;
      }),
    );
    await renderScreen();

    await typeCode('123456');
    expect(spinners()).toHaveLength(1);
    expect(screen.queryByText(new RegExp(`^${SEND_AGAIN}`))).toBeNull();

    await typeCode('654321');
    expect(mockPhoneValidate).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveValidate({ data: { userPhoneRegistrationValidate: { errors: [] } } });
    });
    await flushEffects();
    expect(spinners()).toHaveLength(0);
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  describe('with fake timers', () => {
    /** flushEffects waits on setImmediate, which fake timers freeze, so these tests settle
     *  pending promises with an empty async act instead. */
    const renderWithFakeTimers = async () => {
      await render(
        <ContextForScreen>
          <PhoneRegistrationValidateScreen route={ROUTE(PhoneCodeChannelType.Sms)} />
        </ContextForScreen>,
      );
      await act(async () => {});
    };

    const tick = async (times = 1) => {
      for (let i = 0; i < times; i += 1) {
        await act(() => {
          jest.advanceTimersByTime(1000);
        });
      }
    };

    beforeEach(() => {
      jest.useFakeTimers();
    });

    it('counts down each second and offers a resend once the timer runs out', async () => {
      await renderWithFakeTimers();

      await tick();
      expect(screen.getByText(`${SEND_AGAIN} 02:29`)).toBeTruthy();

      await tick(149);
      expect(screen.getByText(`${SEND_AGAIN} 00:00`)).toBeTruthy();

      await tick();
      // Timer expiry with no error shows only the other-channel hint and the button.
      expect(screen.getByText(SEND_AGAIN)).toBeTruthy();
      expect(screen.getByText(otherChannel('SMS', 'WhatsApp'))).toBeTruthy();
      expect(screen.queryByText(GENERIC)).toBeNull();

      // Once the timer is spent and the status has moved on, further ticks change nothing.
      await tick();
      expect(screen.getByText(SEND_AGAIN)).toBeTruthy();
    });

    it('does not switch to resend when the timer runs out after a successful validation', async () => {
      resolveWithErrors([]);
      await renderWithFakeTimers();

      await act(async () => {
        await fireEvent.changeText(screen.getByPlaceholderText(CODE_INPUT), '123456');
      });
      expect(alertSpy).toHaveBeenCalledTimes(1);

      await tick(152);
      expect(screen.queryByText(new RegExp(`^${SEND_AGAIN}`))).toBeNull();
    });
  });
});

import { PhoneCodeChannelType } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { PhoneValidationStackParamList } from '@app/navigation/stack-param-lists';
import { PhoneLoginInitiateType } from '@app/screens/phone-auth-screen/phone-login-initiate-type';
import { PhoneLoginInitiateScreen } from '@app/screens/phone-auth-screen/phone-login-input';
import {
  ErrorType,
  RequestPhoneCodeStatus,
  type UseRequestPhoneCodeReturn,
} from '@app/screens/phone-auth-screen/request-phone-code-login';
import type { RouteProp } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { type StyleProp, StyleSheet, TextInput, type ViewStyle } from 'react-native';

import { expectFocusFill, renderedBox } from '../../../__tests__/helpers/field-fill';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

/** `undefined` keeps the real hook; set it to swap in a config of the test's choosing. */
let mockAppConfigOverride: { value: unknown } | undefined;
jest.mock('@app/hooks/use-app-config', () => {
  const actual = jest.requireActual('@app/hooks/use-app-config');
  return {
    ...actual,
    useAppConfig: () =>
      mockAppConfigOverride ? { appConfig: mockAppConfigOverride.value } : actual.useAppConfig(),
  };
});

/** Reads the app config itself, which the tests above override; only its presence matters. */
jest.mock('@app/components/contact-support-button/contact-support-button', () => {
  const { Text } = jest.requireActual('react-native');
  return { ContactSupportButton: () => <Text>contact-support</Text> };
});

const mockCountryCodePicker = jest.fn();
jest.mock('@app/components/phone-input/country-code-picker', () => ({
  CountryCodePicker: (props: Record<string, unknown>) => {
    mockCountryCodePicker(props);
    return null;
  },
}));

/** Two leaves of the real hook module, kept out of the way so the partial mock below can
 *  still hand the screen its genuine status and error constants: app-check reaches for a
 *  native module no test has, and the location lookup warns about missing API keys. */
jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: undefined, loading: false }),
}));

/** Typed against the hook's own return contract, so renaming a field the screen reads
 *  fails here at compile time instead of leaving these tests green over a screen that
 *  silently falls back to its defaults. */
const mockRequestPhoneCodeLogin: jest.Mock<UseRequestPhoneCodeReturn> = jest.fn();
jest.mock('@app/screens/phone-auth-screen/request-phone-code-login', () => ({
  ...jest.requireActual('@app/screens/phone-auth-screen/request-phone-code-login'),
  useRequestPhoneCodeLogin: () => mockRequestPhoneCodeLogin(),
}));

const route = {
  key: 'phoneLoginInitiate',
  name: 'phoneLoginInitiate',
  params: {
    type: PhoneLoginInitiateType.Login,
    channel: PhoneCodeChannelType.Sms,
    title: 'Use SMS',
  },
} as unknown as RouteProp<PhoneValidationStackParamList, 'phoneLoginInitiate'>;

/** The phone field's `focus`. The React Native Jest preset's TextInput mock puts its
 *  instance methods on the prototype, so this is the very jest.fn the field's ref calls. */
const phoneFieldFocus = () => {
  expect(screen.container.queryAll((node) => node.type === 'TextInput')).toHaveLength(1);
  return (TextInput.prototype as unknown as { focus: jest.Mock }).focus;
};

const routeWith = (
  params: Partial<PhoneValidationStackParamList['phoneLoginInitiate']>,
): RouteProp<PhoneValidationStackParamList, 'phoneLoginInitiate'> => ({
  ...route,
  params: { ...route.params, ...params },
});

const renderScreen = async (screenRoute = route) => {
  const rendered = await render(
    <ContextForScreen>
      <PhoneLoginInitiateScreen route={screenRoute} />
    </ContextForScreen>,
  );
  await flushEffects();
  return rendered;
};

const hookState = (): UseRequestPhoneCodeReturn => mockRequestPhoneCodeLogin();

const withHook = (overrides: Partial<UseRequestPhoneCodeReturn>) => {
  mockRequestPhoneCodeLogin.mockReturnValue({ ...hookState(), ...overrides });
};

const wait = async (ms: number) =>
  act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  });

const pickerProps = () => {
  const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
  return props as {
    countryCode: string;
    countryCodes: string[];
    onSelect: (country: { cca2: string }) => void;
    onClose: () => void;
  };
};

const countryButtonStyle = () => {
  const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
  const style = StyleSheet.flatten(props.buttonStyle as StyleProp<ViewStyle>);
  if (!style) throw new Error('CountryCodePicker received no buttonStyle');
  return style;
};

describe('PhoneLoginInitiateScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAppConfigOverride = undefined;
    mockRequestPhoneCodeLogin.mockReturnValue({
      status: RequestPhoneCodeStatus.InputtingPhoneNumber,
      setStatus: jest.fn(),
      phoneInputInfo: {
        countryCode: 'SV',
        countryCallingCode: '503',
        formattedPhoneNumber: '',
        rawPhoneNumber: '',
      },
      validatedPhoneNumber: undefined,
      error: undefined,
      userSubmitPhoneNumber: jest.fn(),
      phoneCodeChannel: PhoneCodeChannelType.Sms,
      isTelegramSupported: true,
      isWhatsAppSupported: true,
      isSmsSupported: true,
      captchaLoading: false,
      setCountryCode: jest.fn(),
      setPhoneNumber: jest.fn(),
      supportedCountries: ['SV', 'US'],
      loadingSupportedCountries: false,
    });
  });

  it('renders both halves of the phone row', async () => {
    const { getByTestId } = await renderScreen();

    expect(mockCountryCodePicker).toHaveBeenCalled();
    expect(getByTestId('telephoneNumber')).toBeTruthy();
  });

  it("leaves the row's free space to the phone field, not to the country button", async () => {
    const { getByTestId } = await renderScreen();

    /** Both halves growing is what broke the layout: the button took half the row and the
     *  number was squeezed into what was left. Exactly one of them may grow. */
    const button = countryButtonStyle();
    expect(button.flex).toBeUndefined();
    expect(button.flexGrow).toBeUndefined();

    /** rn-vui's Input lays out in one wrapper view styled `[its own container, containerStyle]`,
     *  and its own container style sets no flex, so the flex here is the screen's. */
    const field = StyleSheet.flatten(getByTestId('RNE__Input__view-wrapper').props.style);
    expect(field.flex).toBe(1);
  });

  it('sizes the country button to the flag and the calling code', async () => {
    await renderScreen();

    /** A floor, not a width: it only keeps the button from twitching between a "+1" and a
     *  "+503". Anything that pins a wider size would push the number out again. */
    const button = countryButtonStyle();
    expect(button.minWidth).toBe(110);
    expect(button.width).toBeUndefined();
    expect(button.flexBasis).toBeUndefined();
  });

  it('shows only a spinner while the country code is still loading', async () => {
    withHook({ status: RequestPhoneCodeStatus.LoadingCountryCode });
    await renderScreen();

    const spinners = screen.container.queryAll((node) => node.type === 'ActivityIndicator');
    expect(spinners).toHaveLength(1);
    expect(spinners[0].props.size).toBe('large');
    expect(screen.queryByTestId('telephoneNumber')).toBeNull();
    expect(mockCountryCodePicker).not.toHaveBeenCalled();
  });

  it('shows only a spinner while the supported countries are loading', async () => {
    withHook({ loadingSupportedCountries: true });
    await renderScreen();

    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
    expect(screen.queryByText(LL.PhoneLoginInitiateScreen.header())).toBeNull();
  });

  it('renders the header, the channel button and no error or info by default', async () => {
    await renderScreen();

    expect(screen.getByText(LL.PhoneLoginInitiateScreen.header())).toBeTruthy();
    expect(screen.getByText(LL.PhoneLoginInitiateScreen.sms())).toBeTruthy();
    expect(screen.queryByText('contact-support')).toBeNull();
    expect(screen.queryByText(LL.PhoneLoginInitiateScreen.infoArgentina())).toBeNull();
  });

  it("passes the hook's country and supported countries to the picker", async () => {
    await renderScreen();

    expect(pickerProps().countryCode).toBe('SV');
    expect(pickerProps().countryCodes).toEqual(['SV', 'US']);
  });

  it('falls back to El Salvador when the hook has no phone input yet', async () => {
    withHook({ phoneInputInfo: undefined });
    await renderScreen();

    expect(pickerProps().countryCode).toBe('SV');
    expect(screen.getByTestId('telephoneNumber').props.value).toBeUndefined();
  });

  it('shows the raw phone number and forwards typing to the hook', async () => {
    withHook({
      phoneInputInfo: {
        countryCode: 'US',
        countryCallingCode: '1',
        formattedPhoneNumber: '+1 202 555 0100',
        rawPhoneNumber: '2025550100',
      },
    });
    await renderScreen();

    const field = screen.getByTestId('telephoneNumber');
    expect(field.props.value).toBe('2025550100');
    expect(pickerProps().countryCode).toBe('US');

    await fireEvent.changeText(field, '2025550111');
    expect(hookState().setPhoneNumber).toHaveBeenCalledWith('2025550111');
  });

  it("submits the route's channel through the hook", async () => {
    await renderScreen(routeWith({ channel: PhoneCodeChannelType.Whatsapp }));

    await fireEvent.press(screen.getByText(LL.PhoneLoginInitiateScreen.whatsapp()));

    expect(hookState().userSubmitPhoneNumber).toHaveBeenCalledWith(PhoneCodeChannelType.Whatsapp);
  });

  it('sets the picked country and focuses the phone field shortly after', async () => {
    await renderScreen();
    const focus = phoneFieldFocus();
    focus.mockClear();

    await act(() => pickerProps().onSelect({ cca2: 'US' }));

    expect(hookState().setCountryCode).toHaveBeenCalledWith('US');
    expect(focus).not.toHaveBeenCalled();
    await wait(150);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('refocuses the phone field after the picker closes', async () => {
    await renderScreen();
    const focus = phoneFieldFocus();
    focus.mockClear();

    await act(() => pickerProps().onClose());

    await wait(150);
    expect(focus).not.toHaveBeenCalled();
    await wait(200);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('does not fail if the field is gone when the focus timers fire', async () => {
    const { unmount } = await renderScreen();
    const { onSelect, onClose } = pickerProps();
    await unmount();

    onSelect({ cca2: 'US' });
    onClose();

    await wait(350);
    expect(hookState().setCountryCode).toHaveBeenCalledWith('US');
  });

  it.each([
    [ErrorType.FailedCaptchaError, LL.PhoneLoginInitiateScreen.errorRequestingCaptcha()],
    [ErrorType.RequestCodeError, LL.PhoneLoginInitiateScreen.errorRequestingCode()],
    [ErrorType.TooManyAttemptsError, LL.errors.tooManyRequestsPhoneCode()],
    [ErrorType.InvalidPhoneNumberError, LL.PhoneLoginInitiateScreen.errorInvalidPhoneNumber()],
    [ErrorType.UnsupportedCountryError, LL.PhoneLoginInitiateScreen.errorUnsupportedCountry()],
  ])('shows the %s message with a contact support button', async (error, message) => {
    withHook({ error });
    await renderScreen();

    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByText('contact-support')).toBeTruthy();
  });

  it('shows no error box for an error type it does not know', async () => {
    withHook({ error: 'SomethingElse' as UseRequestPhoneCodeReturn['error'] });
    await renderScreen();

    expect(screen.queryByText('contact-support')).toBeNull();
  });

  it('says the country is unsupported when no channel is available there', async () => {
    withHook({
      error: ErrorType.RequestCodeError,
      isSmsSupported: false,
      isWhatsAppSupported: false,
      isTelegramSupported: false,
    });
    await renderScreen();

    // Overrides whatever request error the hook reported.
    expect(screen.getByText(LL.PhoneLoginInitiateScreen.errorUnsupportedCountry())).toBeTruthy();
    expect(screen.queryByText(LL.PhoneLoginInitiateScreen.errorRequestingCode())).toBeNull();
  });

  it.each([
    ['SMS', { isSmsSupported: false, isWhatsAppSupported: false }],
    ['WhatsApp', { isSmsSupported: false, isTelegramSupported: false }],
  ])('is satisfied by any one channel being supported (%s off)', async (_, flags) => {
    withHook(flags);
    await renderScreen();

    expect(screen.queryByText('contact-support')).toBeNull();
  });

  it('lets account creation through for every country, since the block list is empty', async () => {
    // The block list holds only "", which a set country code can never match.
    await renderScreen(routeWith({ type: PhoneLoginInitiateType.CreateAccount }));

    expect(screen.queryByText('contact-support')).toBeNull();
    await fireEvent.press(screen.getByText(LL.PhoneLoginInitiateScreen.sms()));
    expect(hookState().userSubmitPhoneNumber).toHaveBeenCalledWith(PhoneCodeChannelType.Sms);
  });

  it('lets account creation through before a country is known', async () => {
    withHook({ phoneInputInfo: undefined });
    await renderScreen(routeWith({ type: PhoneLoginInitiateType.CreateAccount }));

    expect(screen.queryByText('contact-support')).toBeNull();
  });

  it('shows the Argentina notice for Argentinian numbers', async () => {
    withHook({
      phoneInputInfo: {
        countryCode: 'AR',
        countryCallingCode: '54',
        formattedPhoneNumber: '',
        rawPhoneNumber: '',
      },
    });
    await renderScreen();

    expect(screen.getByText(LL.PhoneLoginInitiateScreen.infoArgentina())).toBeTruthy();
  });

  it('goes to the Telegram validation screen once a Telegram code is requested', async () => {
    withHook({
      status: RequestPhoneCodeStatus.SuccessRequestingCode,
      phoneCodeChannel: PhoneCodeChannelType.Telegram,
      validatedPhoneNumber: '+50370001234',
    });
    await renderScreen(routeWith({ onboarding: true }));

    expect(hookState().setStatus).toHaveBeenCalledWith(RequestPhoneCodeStatus.InputtingPhoneNumber);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('telegramLoginValidate', {
      phone: '+50370001234',
      type: PhoneLoginInitiateType.Login,
      onboarding: true,
    });
  });

  it('goes to the code validation screen once an SMS or WhatsApp code is requested', async () => {
    withHook({
      status: RequestPhoneCodeStatus.SuccessRequestingCode,
      phoneCodeChannel: PhoneCodeChannelType.Whatsapp,
      validatedPhoneNumber: '+50370001234',
    });
    await renderScreen(routeWith({ type: PhoneLoginInitiateType.CreateAccount }));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('phoneLoginValidate', {
      type: PhoneLoginInitiateType.CreateAccount,
      phone: '+50370001234',
      channel: PhoneCodeChannelType.Whatsapp,
      onboarding: undefined,
    });
  });

  it.each([
    [PhoneCodeChannelType.Telegram, 'telegramLoginValidate'],
    [PhoneCodeChannelType.Sms, 'phoneLoginValidate'],
  ])('passes an empty phone when none was validated (%s)', async (channel, target) => {
    withHook({
      status: RequestPhoneCodeStatus.SuccessRequestingCode,
      phoneCodeChannel: channel,
      validatedPhoneNumber: undefined,
    });
    await renderScreen();

    expect(mockNavigate).toHaveBeenCalledWith(target, expect.objectContaining({ phone: '' }));
  });

  it('does not navigate while the phone number is still being entered', async () => {
    await renderScreen();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(hookState().setStatus).not.toHaveBeenCalled();
  });

  it('prefills the test phone number on the local instance, with its country', async () => {
    mockAppConfigOverride = { value: { blinkInstance: { id: 'Local' } } };
    await renderScreen();

    // A Salvadoran number: chosen with it, so a detected country cannot make it invalid.
    // The screen fills it on a zero timeout after mount, which the render does not wait for.
    await waitFor(() => expect(hookState().setCountryCode).toHaveBeenCalledWith('SV'));
    expect(hookState().setPhoneNumber).toHaveBeenCalledWith('66667777');
  });

  it('does not prefill on other instances', async () => {
    await renderScreen();

    expect(hookState().setPhoneNumber).not.toHaveBeenCalled();
    expect(hookState().setCountryCode).not.toHaveBeenCalled();
  });

  it('does not prefill when there is no app config', async () => {
    mockAppConfigOverride = { value: undefined };
    await renderScreen();

    expect(hookState().setPhoneNumber).not.toHaveBeenCalled();
  });

  it('fills the number field and the country button alike, darker while the field has focus', async () => {
    const { getByTestId } = await renderScreen();
    const field = getByTestId('telephoneNumber');

    await expectFocusFill({
      startsFocused: true,
      surfaces: () => [renderedBox(field), countryButtonStyle()],
      focus: () => fireEvent(field, 'focus'),
      blur: () => fireEvent(field, 'blur'),
    });
  });
});

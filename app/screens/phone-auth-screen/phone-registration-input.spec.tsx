import { PhoneCodeChannelType } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { PhoneRegistrationInitiateScreen } from '@app/screens/phone-auth-screen/phone-registration-input';
import {
  ErrorType,
  RequestPhoneCodeStatus,
  type UseRequestPhoneCodeReturn,
} from '@app/screens/phone-auth-screen/request-phone-code-registration';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';

import { expectFocusFill, renderedBox } from '../../../__tests__/helpers/field-fill';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockCountryCodePicker = jest.fn();
jest.mock('@app/components/phone-input/country-code-picker', () => ({
  CountryCodePicker: (props: Record<string, unknown>) => {
    mockCountryCodePicker(props);
    return null;
  },
}));

/** The real hook module is loaded for its status and error constants, so the location
 *  lookup it pulls in is stubbed to keep its missing-API-key warning out of the run. */
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: undefined, loading: false }),
}));

/** Typed against the hook's own return contract, so renaming a field the screen reads
 *  fails here at compile time instead of leaving these tests green over a screen that
 *  silently falls back to its defaults. */
const mockRequestPhoneCodeRegistration: jest.Mock<UseRequestPhoneCodeReturn> = jest.fn();
jest.mock('@app/screens/phone-auth-screen/request-phone-code-registration', () => ({
  ...jest.requireActual('@app/screens/phone-auth-screen/request-phone-code-registration'),
  useRequestPhoneCodeRegistration: () => mockRequestPhoneCodeRegistration(),
}));

/** The buttons and rn-vui's `Input` are composite, so each is wrapped in a host element
 *  that carries the props the screen hands it; the real component still renders inside. */
jest.mock('@app/components/atomic/blink-primary-button', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('@app/components/atomic/blink-primary-button');
  return {
    ...actual,
    BlinkPrimaryButton: (props: Record<string, unknown>) =>
      ReactActual.createElement(
        'View',
        { testID: 'mock-blink-primary-button', componentProps: props },
        ReactActual.createElement(actual.BlinkPrimaryButton, props),
      ),
  };
});

jest.mock('@app/components/atomic/blink-secondary-button', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('@app/components/atomic/blink-secondary-button');
  return {
    ...actual,
    BlinkSecondaryButton: (props: Record<string, unknown>) =>
      ReactActual.createElement(
        'View',
        { testID: 'mock-blink-secondary-button', componentProps: props },
        ReactActual.createElement(actual.BlinkSecondaryButton, props),
      ),
  };
});

jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('@rn-vui/themed');
  const Input = ReactActual.forwardRef((props: Record<string, unknown>, ref) =>
    ReactActual.createElement(
      'View',
      { testID: 'mock-themed-input', componentProps: props },
      ReactActual.createElement(actual.Input, { ...props, ref }),
    ),
  );
  return { ...actual, Input };
});

/** Props a wrapped composite received, read off its host stand-in. */
const propsOf = (testID: string) => screen.getByTestId(testID).props.componentProps;
const PRIMARY = 'mock-blink-primary-button';
const SECONDARY = 'mock-blink-secondary-button';

/** The one host element of a type, as the removed type queries guaranteed. */
const getOnlyHost = (type: string) => {
  const matches = screen.container.queryAll((node) => node.type === type);
  expect(matches).toHaveLength(1);
  return matches[0];
};

loadLocale('en');
const LL = i18nObject('en');

const baseHookReturn = (): UseRequestPhoneCodeReturn => ({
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
  isWhatsAppSupported: true,
  isSmsSupported: true,
  setCountryCode: jest.fn(),
  setPhoneNumber: jest.fn(),
  supportedCountries: ['SV', 'US'],
});

const withHook = (overrides: Partial<UseRequestPhoneCodeReturn>) => {
  const value = { ...baseHookReturn(), ...overrides };
  mockRequestPhoneCodeRegistration.mockReturnValue(value);
  return value;
};

const lastPickerProps = () => {
  const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
  return props as {
    countryCode: string;
    countryCodes: string[];
    onSelect: (country: { cca2: string }) => void;
  };
};

const renderScreen = async () => {
  const screen = await render(
    <ContextForScreen>
      <PhoneRegistrationInitiateScreen />
    </ContextForScreen>,
  );
  await flushEffects();
  return screen;
};

const countryButtonStyle = () => {
  const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
  const style = StyleSheet.flatten(props.buttonStyle as StyleProp<ViewStyle>);
  if (!style) throw new Error('CountryCodePicker received no buttonStyle');
  return style;
};

describe('PhoneRegistrationInitiateScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequestPhoneCodeRegistration.mockReturnValue(baseHookReturn());
  });

  it('renders both halves of the phone row', async () => {
    const { getByTestId } = await renderScreen();

    /** Reached by the same test id as the login screen's field. Querying the rn-vui
     *  component type instead would break on any upgrade that re-wraps `Input`, and would
     *  leave the field unreachable from e2e and accessibility tooling. */
    expect(mockCountryCodePicker).toHaveBeenCalled();
    expect(getByTestId('telephoneNumber')).toBeTruthy();
  });

  it("leaves the row's free space to the phone field, not to the country button", async () => {
    await renderScreen();

    /** The registration screen carried its own copy of the login screen's row styles, so
     *  it grew the country button in the same way and needs the same guard. */
    const button = countryButtonStyle();
    expect(button.flex).toBeUndefined();
    expect(button.flexGrow).toBeUndefined();

    const field = StyleSheet.flatten(propsOf('mock-themed-input').containerStyle);
    expect(field.flex).toBe(1);
  });

  it('sizes the country button to the flag and the calling code', async () => {
    await renderScreen();

    const button = countryButtonStyle();
    expect(button.minWidth).toBe(110);
    expect(button.width).toBeUndefined();
    expect(button.flexBasis).toBeUndefined();
  });

  it('shows only a spinner while the country code is loading', async () => {
    withHook({ status: RequestPhoneCodeStatus.LoadingCountryCode });
    const { queryByTestId, queryByText } = await renderScreen();

    expect(getOnlyHost('ActivityIndicator').props.size).toBe('large');
    expect(queryByTestId('telephoneNumber')).toBeNull();
    expect(queryByText(LL.PhoneRegistrationInitiateScreen.header())).toBeNull();
    expect(mockCountryCodePicker).not.toHaveBeenCalled();
  });

  it('renders the header and no error or info by default', async () => {
    const { getByText, queryByText } = await renderScreen();

    expect(getByText(LL.PhoneRegistrationInitiateScreen.header())).toBeTruthy();
    expect(queryByText(LL.PhoneLoginInitiateScreen.infoArgentina())).toBeNull();
    expect(queryByText(LL.PhoneRegistrationInitiateScreen.errorRequestingCode())).toBeNull();
  });

  it.each([
    [ErrorType.RequestCodeError, () => LL.PhoneRegistrationInitiateScreen.errorRequestingCode()],
    [ErrorType.TooManyAttemptsError, () => LL.errors.tooManyRequestsPhoneCode()],
    [
      ErrorType.InvalidPhoneNumberError,
      () => LL.PhoneRegistrationInitiateScreen.errorInvalidPhoneNumber(),
    ],
    [
      ErrorType.UnsupportedCountryError,
      () => LL.PhoneRegistrationInitiateScreen.errorUnsupportedCountry(),
    ],
  ])('shows the message for a %s', async (error, message) => {
    withHook({ error });
    const { getByText } = await renderScreen();

    expect(getByText(message())).toBeTruthy();
  });

  it('shows no message for an error type it does not know', async () => {
    withHook({ error: 'SomethingElse' as UseRequestPhoneCodeReturn['error'] });
    const { queryByText } = await renderScreen();

    for (const message of [
      LL.PhoneRegistrationInitiateScreen.errorRequestingCode(),
      LL.errors.tooManyRequestsPhoneCode(),
      LL.PhoneRegistrationInitiateScreen.errorInvalidPhoneNumber(),
      LL.PhoneRegistrationInitiateScreen.errorUnsupportedCountry(),
    ]) {
      expect(queryByText(message)).toBeNull();
    }
  });

  it('reports an unsupported country and offers no button when neither channel is supported', async () => {
    withHook({
      isSmsSupported: false,
      isWhatsAppSupported: false,
      error: ErrorType.RequestCodeError,
    });
    const { getByText, queryByText } = await renderScreen();

    // The unsupported-country message overrides whatever error the hook reported.
    expect(getByText(LL.PhoneRegistrationInitiateScreen.errorUnsupportedCountry())).toBeTruthy();
    expect(queryByText(LL.PhoneRegistrationInitiateScreen.errorRequestingCode())).toBeNull();
    expect(screen.queryAllByTestId(PRIMARY)).toHaveLength(0);
    expect(screen.queryAllByTestId(SECONDARY)).toHaveLength(0);
  });

  it('offers SMS as primary and WhatsApp as secondary when both are supported', async () => {
    const hook = withHook({});
    const { getByText } = await renderScreen();

    await fireEvent.press(getByText(LL.PhoneRegistrationInitiateScreen.sms()));
    expect(hook.userSubmitPhoneNumber).toHaveBeenLastCalledWith(PhoneCodeChannelType.Sms);

    await fireEvent.press(getByText(LL.PhoneRegistrationInitiateScreen.whatsapp()));
    expect(hook.userSubmitPhoneNumber).toHaveBeenLastCalledWith(PhoneCodeChannelType.Whatsapp);
    expect(hook.userSubmitPhoneNumber).toHaveBeenCalledTimes(2);
  });

  it('marks only the SMS button as loading while an SMS code is requested', async () => {
    withHook({
      status: RequestPhoneCodeStatus.RequestingCode,
      phoneCodeChannel: PhoneCodeChannelType.Sms,
    });
    await renderScreen();

    expect(propsOf(PRIMARY).loading).toBe(true);
    expect(propsOf(SECONDARY).loading).toBe(false);
  });

  it('marks only the WhatsApp button as loading while a WhatsApp code is requested', async () => {
    withHook({
      status: RequestPhoneCodeStatus.RequestingCode,
      phoneCodeChannel: PhoneCodeChannelType.Whatsapp,
    });
    await renderScreen();

    expect(propsOf(PRIMARY).loading).toBe(false);
    expect(propsOf(SECONDARY).loading).toBe(true);
  });

  it('does not mark either button as loading while the user is still typing', async () => {
    await renderScreen();

    expect(propsOf(PRIMARY).loading).toBe(false);
    expect(propsOf(SECONDARY).loading).toBe(false);
  });

  it('offers a single SMS button when only SMS is supported', async () => {
    const hook = withHook({
      isWhatsAppSupported: false,
      status: RequestPhoneCodeStatus.RequestingCode,
      phoneCodeChannel: PhoneCodeChannelType.Sms,
    });
    const { queryByText } = await renderScreen();

    const button = { props: propsOf(PRIMARY) };
    expect(button.props.title).toBe(LL.PhoneRegistrationInitiateScreen.sms());
    expect(button.props.loading).toBe(true);
    expect(screen.queryAllByTestId(SECONDARY)).toHaveLength(0);
    expect(queryByText(LL.PhoneRegistrationInitiateScreen.whatsapp())).toBeNull();

    button.props.onPress();
    expect(hook.userSubmitPhoneNumber).toHaveBeenCalledWith(PhoneCodeChannelType.Sms);
  });

  it('does not mark the lone SMS button as loading for a WhatsApp request', async () => {
    withHook({
      isWhatsAppSupported: false,
      status: RequestPhoneCodeStatus.RequestingCode,
      phoneCodeChannel: PhoneCodeChannelType.Whatsapp,
    });
    await renderScreen();

    expect(propsOf(PRIMARY).loading).toBe(false);
  });

  it('offers a single WhatsApp button when only WhatsApp is supported', async () => {
    const hook = withHook({
      isSmsSupported: false,
      status: RequestPhoneCodeStatus.RequestingCode,
      phoneCodeChannel: PhoneCodeChannelType.Whatsapp,
    });
    const { queryByText } = await renderScreen();

    const button = { props: propsOf(PRIMARY) };
    expect(button.props.title).toBe(LL.PhoneRegistrationInitiateScreen.whatsapp());
    expect(button.props.loading).toBe(true);
    expect(screen.queryAllByTestId(SECONDARY)).toHaveLength(0);
    expect(queryByText(LL.PhoneRegistrationInitiateScreen.sms())).toBeNull();
    expect(queryByText(LL.PhoneRegistrationInitiateScreen.errorUnsupportedCountry())).toBeNull();

    button.props.onPress();
    expect(hook.userSubmitPhoneNumber).toHaveBeenCalledWith(PhoneCodeChannelType.Whatsapp);
  });

  it('does not mark the lone WhatsApp button as loading for an SMS request', async () => {
    withHook({
      isSmsSupported: false,
      status: RequestPhoneCodeStatus.RequestingCode,
      phoneCodeChannel: PhoneCodeChannelType.Sms,
    });
    await renderScreen();

    expect(propsOf(PRIMARY).loading).toBe(false);
  });

  it('shows the Argentina notice for an Argentine number', async () => {
    withHook({
      phoneInputInfo: {
        countryCode: 'AR',
        countryCallingCode: '54',
        formattedPhoneNumber: '',
        rawPhoneNumber: '',
      },
    });
    const { getByText } = await renderScreen();

    expect(getByText(LL.PhoneLoginInitiateScreen.infoArgentina())).toBeTruthy();
    expect(lastPickerProps().countryCode).toBe('AR');
  });

  it('falls back to El Salvador in the picker when no phone info is known', async () => {
    withHook({ phoneInputInfo: undefined });
    const { getByTestId, queryByText } = await renderScreen();

    expect(lastPickerProps().countryCode).toBe('SV');
    expect(getByTestId('telephoneNumber').props.value).toBeUndefined();
    expect(queryByText(LL.PhoneLoginInitiateScreen.infoArgentina())).toBeNull();
  });

  it('passes the supported countries to the picker and forwards a selection', async () => {
    const hook = withHook({ supportedCountries: ['SV', 'US', 'AR'] });
    await renderScreen();

    const picker = lastPickerProps();
    expect(picker.countryCodes).toEqual(['SV', 'US', 'AR']);
    picker.onSelect({ cca2: 'US' });
    expect(hook.setCountryCode).toHaveBeenCalledWith('US');
  });

  it('shows the raw number in the field and forwards typed text', async () => {
    const hook = withHook({
      phoneInputInfo: {
        countryCode: 'SV',
        countryCallingCode: '503',
        formattedPhoneNumber: '+503 7012 3456',
        rawPhoneNumber: '70123456',
      },
    });
    const { getByTestId } = await renderScreen();

    const field = getByTestId('telephoneNumber');
    expect(field.props.value).toBe('70123456');
    expect(field.props.placeholder).toBe('123-456-7890');

    await fireEvent.changeText(field, '7012');
    expect(hook.setPhoneNumber).toHaveBeenCalledWith('7012');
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

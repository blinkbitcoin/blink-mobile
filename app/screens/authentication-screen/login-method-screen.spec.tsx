import type { Option } from '@app/components/option-selector';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import {
  LoginChannels,
  LoginMethodScreen,
} from '@app/screens/authentication-screen/login-method-screen';
import { PhoneLoginInitiateType } from '@app/screens/phone-auth-screen/phone-login-initiate-type';
import type { RouteProp } from '@react-navigation/native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { ContextForScreen, ContextForScreenWithTheme } from '../../../__tests__/screens/helper';

loadLocale('en');

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

let mockPhoneCodeLogin = {
  isTelegramSupported: true,
  isSmsSupported: true,
  isWhatsAppSupported: true,
  loadingSupportedCountries: false,
};

/** The barrel pulls in firebase app-check; only the support flags matter here. */
jest.mock('@app/screens/phone-auth-screen', () => ({
  ...jest.requireActual('@app/screens/phone-auth-screen/phone-login-initiate-type'),
  useRequestPhoneCodeLogin: () => mockPhoneCodeLogin,
}));

/** Stands in for the selector so the screen's own options and selection handling can be
 *  driven directly, without the real selector's auto-select of the recommended entry. */
const mockSelectorProps = jest.fn();
jest.mock('@app/components/option-selector', () => ({
  OptionSelector: (props: {
    options: Option[];
    selected?: string;
    onSelect: (value: string) => void;
    loading?: boolean;
  }) => {
    mockSelectorProps(props);
    return (
      <>
        {props.options.map((option) => (
          <Pressable
            key={option.value}
            testID={`option-${option.value}`}
            onPress={() => props.onSelect(option.value)}
          >
            <Text>{option.label}</Text>
          </Pressable>
        ))}
        <Pressable testID="option-empty" onPress={() => props.onSelect('')} />
      </>
    );
  },
}));

jest.mock('@app/assets/logo/app-logo-dark.svg', () => 'AppLogoDark');
jest.mock('@app/assets/logo/blink-logo-light.svg', () => 'AppLogoLight');

/** The logos are mocked as host elements of these types. */
const AppLogoDark = 'AppLogoDark';
const AppLogoLight = 'AppLogoLight';
const logos = (type: string) => screen.container.queryAll((node) => node.type === type);

type LoginParams = RootStackParamList['login'];

const buildRoute = (params: LoginParams): RouteProp<RootStackParamList, 'login'> =>
  ({ key: 'login', name: 'login', params }) as RouteProp<RootStackParamList, 'login'>;

const renderScreen = async (
  params: LoginParams = { type: PhoneLoginInitiateType.Login },
  mode: 'light' | 'dark' | undefined = undefined,
) =>
  render(
    mode ? (
      <ContextForScreenWithTheme mode={mode}>
        <LoginMethodScreen route={buildRoute(params)} />
      </ContextForScreenWithTheme>
    ) : (
      <ContextForScreen>
        <LoginMethodScreen route={buildRoute(params)} />
      </ContextForScreen>
    ),
  );

const lastSelectorProps = () =>
  mockSelectorProps.mock.lastCall?.[0] as {
    options: Option[];
    selected?: string;
    loading?: boolean;
  };

describe('LoginMethodScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPhoneCodeLogin = {
      isTelegramSupported: true,
      isSmsSupported: true,
      isWhatsAppSupported: true,
      loadingSupportedCountries: false,
    };
  });

  it('renders the title and the light logo, with no submit button until a channel is chosen', async () => {
    await renderScreen();

    expect(screen.getByText('Select preferred login method.')).toBeTruthy();
    expect(logos(AppLogoLight)).toHaveLength(1);
    expect(logos(AppLogoDark)).toHaveLength(0);
    expect(screen.queryByText('Use Telegram')).toBeNull();
    expect(lastSelectorProps().selected).toBeUndefined();
  });

  it('swaps in the dark logo when the theme is dark', async () => {
    await renderScreen(undefined, 'dark');

    expect(logos(AppLogoDark)).toHaveLength(1);
    expect(logos(AppLogoLight)).toHaveLength(0);
  });

  it('offers every channel, with Telegram recommended and email open for a login', async () => {
    await renderScreen();

    expect(lastSelectorProps().options).toEqual([
      {
        label: 'Telegram',
        value: LoginChannels.Telegram,
        icon: 'telegram-simple',
        active: true,
        recommended: true,
      },
      { label: 'SMS', value: LoginChannels.Sms, icon: 'phone', active: true },
      { label: 'WhatsApp', value: LoginChannels.Whatsapp, icon: 'chat', active: true },
      { label: 'Email', value: LoginChannels.Email, icon: 'email-add', active: true },
    ]);
    expect(lastSelectorProps().loading).toBe(false);
  });

  it('marks the unsupported phone channels and email inactive when creating an account', async () => {
    mockPhoneCodeLogin = {
      isTelegramSupported: false,
      isSmsSupported: false,
      isWhatsAppSupported: false,
      loadingSupportedCountries: true,
    };
    await renderScreen({ type: PhoneLoginInitiateType.CreateAccount });

    const { options, loading } = lastSelectorProps();
    expect(options.map((option) => [option.value, option.active])).toEqual([
      [LoginChannels.Telegram, false],
      [LoginChannels.Sms, false],
      [LoginChannels.Whatsapp, false],
      [LoginChannels.Email, false],
    ]);
    expect(loading).toBe(true);
  });

  it('ignores an empty selection', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByTestId('option-empty'));

    expect(lastSelectorProps().selected).toBeUndefined();
    expect(screen.queryByText(/^Use /)).toBeNull();
  });

  it('routes an email choice to the email login', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByTestId(`option-${LoginChannels.Email}`));
    expect(lastSelectorProps().selected).toBe(LoginChannels.Email);
    await fireEvent.press(screen.getByText('Use Email'));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('emailLoginInitiate');
  });

  it.each([
    [LoginChannels.Telegram, 'Use Telegram'],
    [LoginChannels.Sms, 'Use SMS'],
    [LoginChannels.Whatsapp, 'Use WhatsApp'],
  ])('routes a %s login to the phone flow titled for logging in', async (channel, title) => {
    await renderScreen({ type: PhoneLoginInitiateType.Login });

    await fireEvent.press(screen.getByTestId(`option-${channel}`));
    await fireEvent.press(screen.getByText(title));

    expect(mockNavigate).toHaveBeenCalledWith('phoneFlow', {
      screen: 'phoneLoginInitiate',
      params: {
        type: PhoneLoginInitiateType.Login,
        onboarding: undefined,
        channel,
        title,
      },
    });
  });

  it.each([
    [LoginChannels.Telegram, 'Set up Telegram login'],
    [LoginChannels.Sms, 'Set up SMS login'],
    [LoginChannels.Whatsapp, 'Set up WhatsApp login'],
  ])('titles the phone flow for setting up %s during onboarding', async (channel, setupTitle) => {
    await renderScreen({ type: PhoneLoginInitiateType.CreateAccount, onboarding: true });

    await fireEvent.press(screen.getByTestId(`option-${channel}`));
    // The button keeps the login wording; only the next screen gets the set-up title.
    await fireEvent.press(screen.getByText(/^Use /));

    expect(mockNavigate).toHaveBeenCalledWith('phoneFlow', {
      screen: 'phoneLoginInitiate',
      params: {
        type: PhoneLoginInitiateType.CreateAccount,
        onboarding: true,
        channel,
        title: setupTitle,
      },
    });
  });

  it('switches the submit button to the newest choice', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByTestId(`option-${LoginChannels.Sms}`));
    expect(screen.getByText('Use SMS')).toBeTruthy();

    await fireEvent.press(screen.getByTestId(`option-${LoginChannels.Whatsapp}`));

    expect(screen.queryByText('Use SMS')).toBeNull();
    expect(screen.getByText('Use WhatsApp')).toBeTruthy();
  });
});

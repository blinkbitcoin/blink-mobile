import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import theme from '@app/rne-theme/theme';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { expectFocusFill, renderedBox } from '../../../__tests__/helpers/field-fill';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const mockEmailInitiate = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserEmailRegistrationInitiateMutation: () => [mockEmailInitiate, { loading: false }],
}));

let mockHasAuthenticator = false;
jest.mock('@app/screens/settings-screen/account/login-methods-hook', () => ({
  useLoginMethods: () => ({ hasAuthenticator: mockHasAuthenticator }),
}));

/** The primary button is composite, so it is wrapped in a host element that carries the
 *  props the screen hands it; the real button still renders inside and takes the presses. */
jest.mock('@app/components/atomic/blink-primary-button', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('@app/components/atomic/blink-primary-button');
  return {
    ...actual,
    BlinkPrimaryButton: (props: Record<string, unknown>) =>
      ReactActual.createElement(
        'View',
        { testID: 'mock-blink-primary-button', buttonProps: props },
        ReactActual.createElement(actual.BlinkPrimaryButton, props),
      ),
  };
});

import { EmailRegistrationInitiateScreen } from '@app/screens/email-registration-screen/email-registration-initiate';
import { LoginMethodAddition } from '@app/types/two-factor-enforcement';

loadLocale('en');
const LL = i18nObject('en');

const EMAIL = 'someone@example.com';

const makeRoute = (
  params: RootStackParamList['emailRegistrationInitiate'],
): RouteProp<RootStackParamList, 'emailRegistrationInitiate'> => ({
  key: 'emailRegistrationInitiate',
  name: 'emailRegistrationInitiate',
  params,
});

const initiatedResponse = {
  data: {
    userEmailRegistrationInitiate: { errors: [], emailRegistrationId: 'reg' },
  },
};

const submitEmail = async (params: RootStackParamList['emailRegistrationInitiate']) => {
  await render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <EmailRegistrationInitiateScreen route={makeRoute(params)} />
      </TypesafeI18n>
    </ThemeProvider>,
  );
  await fireEvent.changeText(
    screen.getByPlaceholderText(LL.EmailRegistrationInitiateScreen.placeholder()),
    EMAIL,
  );
  await act(async () => {
    await fireEvent.press(screen.getByText(LL.EmailRegistrationInitiateScreen.send()));
  });
};

describe('EmailRegistrationInitiateScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHasAuthenticator = false;
    mockEmailInitiate.mockResolvedValue(initiatedResponse);
  });

  it('hands the code screen the registration it started', async () => {
    await submitEmail(undefined);

    expect(mockEmailInitiate).toHaveBeenCalledWith({
      variables: { input: { email: EMAIL } },
    });
    expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationValidate', {
      emailRegistrationId: 'reg',
      email: EMAIL,
      onboarding: false,
      hasUsername: false,
    });
  });

  it("asks for the authenticator's code first on an account that has one", async () => {
    mockHasAuthenticator = true;

    await submitEmail(undefined);

    expect(mockEmailInitiate).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('loginMethodCode', {
      addition: LoginMethodAddition.Email,
      email: EMAIL,
      onboarding: false,
      hasUsername: false,
    });
  });

  it('asks for the code when the server wants one the account did not show yet', async () => {
    mockEmailInitiate.mockResolvedValue({
      data: {
        userEmailRegistrationInitiate: {
          errors: [{ message: 'required', code: 'TOTP_CODE_REQUIRED' }],
          emailRegistrationId: null,
        },
      },
    });

    await submitEmail(undefined);

    expect(mockNavigate).toHaveBeenCalledWith('loginMethodCode', {
      addition: LoginMethodAddition.Email,
      email: EMAIL,
      onboarding: false,
      hasUsername: false,
    });
    expect(mockNavigate).not.toHaveBeenCalledWith('emailRegistrationValidate', expect.anything());
  });

  /** Once confirmed, the email goes on with the onboarding rather than to the settings,
   *  which an onboarding stack may not have. */
  describe('asking for the code during the onboarding', () => {
    const ONBOARDING = { onboarding: true, hasUsername: true };
    const CODE_SCREEN_PARAMS = {
      addition: LoginMethodAddition.Email,
      email: EMAIL,
      ...ONBOARDING,
    };

    it('carries it on to the code on an account with an authenticator', async () => {
      mockHasAuthenticator = true;

      await submitEmail(ONBOARDING);

      expect(mockNavigate).toHaveBeenCalledWith('loginMethodCode', CODE_SCREEN_PARAMS);
    });

    it('carries it on to the code the server asks for', async () => {
      mockEmailInitiate.mockResolvedValue({
        data: {
          userEmailRegistrationInitiate: {
            errors: [{ message: 'required', code: 'TOTP_CODE_REQUIRED' }],
            emailRegistrationId: null,
          },
        },
      });

      await submitEmail(ONBOARDING);

      expect(mockNavigate).toHaveBeenCalledWith('loginMethodCode', CODE_SCREEN_PARAMS);
    });
  });

  it("says the server's refusal under the field", async () => {
    mockEmailInitiate.mockResolvedValue({
      data: {
        userEmailRegistrationInitiate: {
          errors: [{ message: 'Already used', code: 'SOMETHING' }],
          emailRegistrationId: null,
        },
      },
    });
    jest.spyOn(console, 'log').mockImplementation(() => {});

    await submitEmail(undefined);

    expect(screen.getByText('Already used')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('says a registration the server answers without its id', async () => {
    mockEmailInitiate.mockResolvedValue({
      data: { userEmailRegistrationInitiate: { errors: [], emailRegistrationId: null } },
    });

    await submitEmail(undefined);

    expect(
      screen.getByText(LL.EmailRegistrationInitiateScreen.missingEmailRegistrationId()),
    ).toBeTruthy();
  });

  it('says an error when the request fails', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockEmailInitiate.mockRejectedValue(new Error('network down'));

    await submitEmail(undefined);

    expect(Alert.alert).toHaveBeenCalledWith(LL.common.error(), 'network down');
  });

  it('logs a failure that is not an error, with nothing to show', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockEmailInitiate.mockRejectedValue('rejected');

    await submitEmail(undefined);

    expect(Alert.alert).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();
  });

  /** The button is off for an address that is not one; the screen checks it again. */
  it('sends nothing for an address that is not one', async () => {
    await render(
      <ThemeProvider>
        <TypesafeI18n locale="en">
          <EmailRegistrationInitiateScreen route={makeRoute(undefined)} />
        </TypesafeI18n>
      </ThemeProvider>,
    );
    await fireEvent.changeText(
      screen.getByPlaceholderText(LL.EmailRegistrationInitiateScreen.placeholder()),
      'not-an-email',
    );

    await act(async () => {
      await screen.getByTestId('mock-blink-primary-button').props.buttonProps.onPress();
    });

    expect(mockEmailInitiate).not.toHaveBeenCalled();
    expect(screen.getByText(LL.EmailRegistrationInitiateScreen.invalidEmail())).toBeTruthy();
  });

  describe('during the onboarding', () => {
    const pressNotNow = async () => {
      await render(
        <ThemeProvider>
          <TypesafeI18n locale="en">
            <EmailRegistrationInitiateScreen
              route={makeRoute({ onboarding: true, hasUsername: mockHasUsername })}
            />
          </TypesafeI18n>
        </ThemeProvider>,
      );
      await fireEvent.press(screen.getByText(LL.common.notNow()));
    };
    let mockHasUsername = false;

    it('goes on to the lightning benefits from Not now', async () => {
      mockHasUsername = false;
      await pressNotNow();

      expect(mockNavigate).toHaveBeenCalledWith('onboarding', {
        screen: 'lightningBenefits',
        params: { onboarding: true },
      });
    });

    it('goes on to support from Not now once a username is set', async () => {
      mockHasUsername = true;
      await pressNotNow();

      expect(mockNavigate).toHaveBeenCalledWith('onboarding', { screen: 'supportScreen' });
    });
  });

  /** The app's theme, not rn-vui's default: the fills are tokens only it defines. */
  it('fills the email field, darker while it has focus, and starts focused', async () => {
    await render(
      <ThemeProvider theme={theme}>
        <TypesafeI18n locale="en">
          <EmailRegistrationInitiateScreen route={makeRoute(undefined)} />
        </TypesafeI18n>
      </ThemeProvider>,
    );
    const field = screen.getByPlaceholderText(LL.EmailRegistrationInitiateScreen.placeholder());

    await expectFocusFill({
      startsFocused: true,
      surfaces: () => [renderedBox(field)],
      focus: () => fireEvent(field, 'focus'),
      blur: () => fireEvent(field, 'blur'),
    });
  });
});

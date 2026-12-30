import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const mockSetEmail = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserEmailRegistrationInitiateMutation: () => [mockSetEmail, { loading: false }],
}));

/** An account without an authenticator: the code the server asks of one is the
 *  return-route spec's. */
jest.mock('@app/screens/settings-screen/account/login-methods-hook', () => ({
  useLoginMethods: () => ({ hasAuthenticator: false }),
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

loadLocale('en');

const PLACEHOLDER = 'hal@finney.org';
const SEND = 'Send code';
const NOT_NOW = 'Not now';

type Params = RootStackParamList['emailRegistrationInitiate'];

const makeRoute = (params: Params): RouteProp<RootStackParamList, 'emailRegistrationInitiate'> => ({
  key: 'emailRegistrationInitiate',
  name: 'emailRegistrationInitiate',
  params,
});

const renderScreen = async (params: Params) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <EmailRegistrationInitiateScreen route={makeRoute(params)} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const primaryButton = () => ({
  props: screen.getByTestId('mock-blink-primary-button').props.buttonProps,
});

const typeEmail = async (email: string) => {
  await fireEvent.changeText(screen.getByPlaceholderText(PLACEHOLDER), email);
};

const pressSend = async () => {
  await act(async () => {
    await fireEvent.press(screen.getByText(SEND));
  });
};

const successResponse = (emailRegistrationId: string | null) => ({
  data: {
    userEmailRegistrationInitiate: {
      errors: [],
      emailRegistrationId,
      me: null,
    },
  },
});

describe('EmailRegistrationInitiateScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('shows the header, the email input and a disabled send button', async () => {
      await renderScreen(undefined);

      expect(
        screen.getByText("Enter your email address, and we'll send you an access code."),
      ).toBeTruthy();
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeTruthy();
      expect(primaryButton().props.disabled).toBe(true);
      expect(primaryButton().props.loading).toBe(false);
      expect(screen.queryByText(NOT_NOW)).toBeNull();
    });

    it('enables the send button only once the input is a valid email', async () => {
      await renderScreen({});

      await typeEmail('not-an-email');
      expect(primaryButton().props.disabled).toBe(true);

      await typeEmail('hal@finney.org');
      expect(screen.getByDisplayValue('hal@finney.org')).toBeTruthy();
      expect(primaryButton().props.disabled).toBe(false);
    });

    it('shows the not now button during onboarding', async () => {
      await renderScreen({ onboarding: true });

      expect(screen.getByText(NOT_NOW)).toBeTruthy();
    });
  });

  describe('submitting', () => {
    it('shows an invalid-email error and sends nothing when submit runs with a bad email', async () => {
      await renderScreen({});
      await typeEmail('nope');

      // The button is disabled for bad input, so invoke its handler directly.
      await act(async () => {
        await primaryButton().props.onPress();
      });

      expect(
        screen.getByText('Invalid email address. Are you sure you entered the right email?'),
      ).toBeTruthy();
      expect(mockSetEmail).not.toHaveBeenCalled();
    });

    it('sends the email and navigates to validation with default flags', async () => {
      mockSetEmail.mockResolvedValue(successResponse('reg-1'));
      await renderScreen(undefined);
      await typeEmail('hal@finney.org');

      await pressSend();

      expect(mockSetEmail).toHaveBeenCalledWith({
        variables: { input: { email: 'hal@finney.org' } },
      });
      expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationValidate', {
        emailRegistrationId: 'reg-1',
        email: 'hal@finney.org',
        onboarding: false,
        hasUsername: false,
      });
      expect(primaryButton().props.loading).toBe(false);
    });

    it('shows the button as loading while the mutation is in flight', async () => {
      let resolveMutation: (value: ReturnType<typeof successResponse>) => void = () => {};
      mockSetEmail.mockReturnValue(
        new Promise((resolve) => {
          resolveMutation = resolve;
        }),
      );
      await renderScreen({});
      await typeEmail('hal@finney.org');
      expect(primaryButton().props.loading).toBe(false);

      await pressSend();

      expect(primaryButton().props.loading).toBe(true);
      expect(mockNavigate).not.toHaveBeenCalled();

      await act(async () => {
        resolveMutation(successResponse('reg-3'));
      });

      expect(primaryButton().props.loading).toBe(false);
      expect(mockNavigate).toHaveBeenCalledWith(
        'emailRegistrationValidate',
        expect.objectContaining({ emailRegistrationId: 'reg-3' }),
      );
    });

    it('forwards the onboarding and username flags to the validation screen', async () => {
      mockSetEmail.mockResolvedValue(successResponse('reg-2'));
      await renderScreen({ onboarding: true, hasUsername: true });
      await typeEmail('hal@finney.org');

      await pressSend();

      expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationValidate', {
        emailRegistrationId: 'reg-2',
        email: 'hal@finney.org',
        onboarding: true,
        hasUsername: true,
      });
    });

    it('shows the first server error and does not navigate', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const errors = [{ message: 'Email already in use' }, { message: 'second' }];
      mockSetEmail.mockResolvedValue({
        data: {
          userEmailRegistrationInitiate: {
            errors,
            emailRegistrationId: null,
            me: null,
          },
        },
      });
      await renderScreen({});
      await typeEmail('hal@finney.org');

      await pressSend();

      expect(screen.getByText('Email already in use')).toBeTruthy();
      expect(logSpy).toHaveBeenCalledWith(errors, 'errors');
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(primaryButton().props.loading).toBe(false);
      logSpy.mockRestore();
    });

    it('shows a missing-id error when the server returns no registration id', async () => {
      mockSetEmail.mockResolvedValue(successResponse(null));
      await renderScreen({});
      await typeEmail('hal@finney.org');

      await pressSend();

      expect(screen.getByText('Missing email registration id')).toBeTruthy();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('shows a missing-id error when the mutation returns no data', async () => {
      mockSetEmail.mockResolvedValue({ data: undefined });
      await renderScreen({});
      await typeEmail('hal@finney.org');

      await pressSend();

      expect(screen.getByText('Missing email registration id')).toBeTruthy();
    });

    it('alerts the error message when the mutation throws an Error', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const failure = new Error('network down');
      mockSetEmail.mockRejectedValue(failure);
      await renderScreen({});
      await typeEmail('hal@finney.org');

      await pressSend();

      expect(alertSpy).toHaveBeenCalledWith('Error', 'network down');
      expect(errorSpy).toHaveBeenCalledWith(failure, 'error in setEmailMutation');
      expect(primaryButton().props.loading).toBe(false);
      alertSpy.mockRestore();
      errorSpy.mockRestore();
    });

    it('only logs, without an alert, when the mutation throws a non-Error', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      mockSetEmail.mockRejectedValue('plain string');
      await renderScreen({});
      await typeEmail('hal@finney.org');

      await pressSend();

      expect(alertSpy).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith('plain string', 'error in setEmailMutation');
      alertSpy.mockRestore();
      errorSpy.mockRestore();
    });
  });

  describe('not now during onboarding', () => {
    it('goes to the support screen when the user already has a username', async () => {
      await renderScreen({ onboarding: true, hasUsername: true });

      await fireEvent.press(screen.getByText(NOT_NOW));

      expect(mockNavigate).toHaveBeenCalledWith('onboarding', {
        screen: 'supportScreen',
      });
    });

    it('goes to the lightning benefits screen when the user has no username', async () => {
      await renderScreen({ onboarding: true });

      await fireEvent.press(screen.getByText(NOT_NOW));

      expect(mockNavigate).toHaveBeenCalledWith('onboarding', {
        screen: 'lightningBenefits',
        params: { onboarding: true },
      });
    });
  });
});

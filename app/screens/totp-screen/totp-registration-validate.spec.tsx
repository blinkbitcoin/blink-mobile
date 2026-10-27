import { SettingsScreenDocument } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { TotpRegistrationValidateScreen } from '@app/screens/totp-screen/totp-registration-validate';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

const mockReset = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ reset: mockReset, getState: () => ({ routes: [] }) }),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { token: 'auth-token-1' } }),
}));

const mockValidate = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserTotpRegistrationValidateMutation: () => [mockValidate],
}));

jest.mock('@app/components/code-input', () => {
  const ReactActual = jest.requireActual('react');
  const { Pressable, Text, View } = jest.requireActual('react-native');
  return {
    CodeInput: ({
      send,
      header,
      loading,
      errorMessage,
      setErrorMessage,
    }: {
      send: (code: string) => void;
      header: string;
      loading: boolean;
      errorMessage: string | undefined;
      setErrorMessage: (msg: string) => void;
    }) =>
      ReactActual.createElement(
        View,
        null,
        ReactActual.createElement(Text, { testID: 'header' }, header),
        ReactActual.createElement(Text, { testID: 'loading' }, String(loading)),
        ReactActual.createElement(Text, { testID: 'error' }, String(errorMessage)),
        ReactActual.createElement(Pressable, {
          testID: 'submit-code',
          onPress: () => send('123456'),
        }),
        ReactActual.createElement(Pressable, {
          testID: 'set-error',
          onPress: () => setErrorMessage('manual error'),
        }),
      ),
  };
});

loadLocale('en');

const route: RouteProp<RootStackParamList, 'totpRegistrationValidate'> = {
  key: 'totpRegistrationValidate',
  name: 'totpRegistrationValidate',
  params: { totpRegistrationId: 'registration-1' },
};

const renderScreen = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <TotpRegistrationValidateScreen route={route} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const submitCode = async () => {
  await act(async () => {
    await fireEvent.press(screen.getByTestId('submit-code'));
  });
};

const result = (payload: {
  errors?: { message: string }[] | null;
  me?: { totpEnabled: boolean } | null;
}) => ({ data: { userTotpRegistrationValidate: payload } });

describe('TotpRegistrationValidateScreen', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('passes the validate header, no loading and no error to the code input', async () => {
    await renderScreen();

    expect(screen.getByTestId('header')).toHaveTextContent(
      'Enter the 6-digit code from your authenticator app to validate your two-factor authentication.',
    );
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('error')).toHaveTextContent(/^$/);
  });

  it('lets the code input set the error message', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByTestId('set-error'));

    expect(screen.getByTestId('error')).toHaveTextContent(/^manual error$/);
  });

  it('validates the code with the registration id and auth token, refetching settings', async () => {
    mockValidate.mockResolvedValue(result({ errors: null, me: { totpEnabled: false } }));
    await renderScreen();

    await submitCode();

    expect(mockValidate).toHaveBeenCalledWith({
      variables: {
        input: {
          totpCode: '123456',
          totpRegistrationId: 'registration-1',
          authToken: 'auth-token-1',
        },
      },
      refetchQueries: [SettingsScreenDocument],
    });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('error')).toHaveTextContent(/^$/);
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('reports loading while the mutation is pending', async () => {
    let finish: (value: unknown) => void = () => {};
    mockValidate.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await renderScreen();

    // fireEvent awaits the handler's promise, which is the pending mutation itself, so
    // start the press without awaiting it and observe the state while it is in flight.
    const pressing = fireEvent.press(screen.getByTestId('submit-code'));
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('true'));

    await act(async () => {
      finish({ data: undefined });
      await pressing;
    });
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('shows the first error message from the server', async () => {
    mockValidate.mockResolvedValue(
      result({ errors: [{ message: 'Invalid code' }, { message: 'second' }], me: null }),
    );
    await renderScreen();

    await submitCode();

    expect(screen.getByTestId('error')).toHaveTextContent(/^Invalid code$/);
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('sets the error message to undefined when the errors list is empty', async () => {
    // An empty errors array is truthy, so the message is replaced with undefined.
    mockValidate.mockResolvedValue(result({ errors: [], me: null }));
    await renderScreen();
    await fireEvent.press(screen.getByTestId('set-error'));

    await submitCode();

    expect(screen.getByTestId('error')).toHaveTextContent(/^undefined$/);
  });

  it('confirms success and resets to the account screen once the user taps OK', async () => {
    mockValidate.mockResolvedValue(result({ errors: null, me: { totpEnabled: true } }));
    await renderScreen();

    await submitCode();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    const [title, message, buttons] = alertSpy.mock.calls[0];
    expect(title).toBe('Success!');
    expect(message).toMatch(/^Two-factor authentication has been enabled\./);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].text).toBe('OK');
    expect(mockReset).not.toHaveBeenCalled();

    buttons[0].onPress();

    expect(mockReset).toHaveBeenCalledWith({
      routes: [{ name: 'Primary' }, { name: 'accountScreen' }],
    });
  });

  it('logs and alerts a generic error when the mutation throws', async () => {
    const error = new Error('network down');
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockValidate.mockRejectedValue(error);
    await renderScreen();

    await submitCode();

    expect(consoleError).toHaveBeenCalledWith(error);
    expect(alertSpy).toHaveBeenCalledWith('Error');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    consoleError.mockRestore();
  });
});

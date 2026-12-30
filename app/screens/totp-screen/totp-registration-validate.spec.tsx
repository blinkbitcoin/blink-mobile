import { SettingsScreenDocument } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { TotpRegistrationValidateScreen } from '@app/screens/totp-screen/totp-registration-validate';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

const mockNavigation = {
  setOptions: jest.fn(),
  setParams: jest.fn(),
  getState: () => ({ routes: [{ key: 'totpRegistrationValidate' }] }),
  addListener: () => jest.fn(),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

const mockShowBackup = jest.fn();
jest.mock('@app/screens/totp-screen/hooks/use-totp-registration-flow', () => ({
  useTotpRegistrationFlow: () => ({
    showBackup: mockShowBackup,
    leave: jest.fn(),
    registrationPrompt: () => undefined,
  }),
}));

jest.mock('@app/custodial/providers/two-factor-enforcement', () => ({
  useTwoFactorEnforcement: () => ({ tier: 2, isEnforced: true }),
}));

jest.mock('@app/utils/analytics', () => ({
  logTwoFactorSetupCompleted: jest.fn(),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { token: 'auth-token-1' } }),
}));

const mockValidate = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserTotpRegistrationValidateMutation: () => [mockValidate],
  useTotpRegistrationStateLazyQuery: () => [
    jest.fn().mockResolvedValue({ data: { me: { id: 'user-1', totpEnabled: false } } }),
  ],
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
          onPress: () => {
            send('123456');
          },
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
  params: { totpRegistrationId: 'registration-1', secret: 'SECRET' },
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
  me?: { id?: string; totpEnabled: boolean } | null;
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

  it('moves on to the backup of the setup key once the authenticator is on', async () => {
    mockValidate.mockResolvedValue(
      result({ errors: null, me: { id: 'user-1', totpEnabled: true } }),
    );
    await renderScreen();

    await submitCode();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(mockShowBackup).toHaveBeenCalledWith({ secret: 'SECRET', userId: 'user-1' });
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

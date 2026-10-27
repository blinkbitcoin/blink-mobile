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

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { name: 'Blink Test' } },
  }),
}));

const mockInitiate = jest.fn();
const mockUseQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useTotpRegistrationScreenQuery: () => mockUseQuery(),
  useUserTotpRegistrationInitiateMutation: () => [mockInitiate],
}));

jest.mock('@app/components/totp-export', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    QrCodeComponent: ({ value }: { value: string }) =>
      ReactActual.createElement(Text, { testID: 'qr-value' }, value),
    CopySecretComponent: ({ secret }: { secret: string }) =>
      ReactActual.createElement(Text, { testID: 'copy-secret' }, secret),
  };
});

import { TotpRegistrationInitiateScreen } from '@app/screens/totp-screen/totp-registration-initiate';

loadLocale('en');

/** Opened from the settings: no route to return to. */
const route: RouteProp<RootStackParamList, 'totpRegistrationInitiate'> = {
  key: 'totpRegistrationInitiate',
  name: 'totpRegistrationInitiate',
  params: undefined,
};

const renderScreen = async () => {
  const utils = await render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <TotpRegistrationInitiateScreen route={route} />
      </TypesafeI18n>
    </ThemeProvider>,
  );
  await act(async () => {});
  return utils;
};

const initiateResult = (payload: unknown) => ({
  data: { userTotpRegistrationInitiate: payload },
});

describe('TotpRegistrationInitiateScreen', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockUseQuery.mockReturnValue({ data: { me: { id: 'u1', username: 'satoshi' } } });
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('shows a spinner and none of the secret while the registration is starting', async () => {
    mockInitiate.mockReturnValue(new Promise(() => {}));
    await render(
      <ThemeProvider>
        <TypesafeI18n locale="en">
          <TotpRegistrationInitiateScreen route={route} />
        </TypesafeI18n>
      </ThemeProvider>,
    );

    expect(mockInitiate).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('qr-value')).toBeNull();
    expect(screen.queryByTestId('copy-secret')).toBeNull();
    expect(screen.queryByText('Next')).toBeNull();
  });

  it('shows the otpauth QR, the secret and instructions once registration starts', async () => {
    mockInitiate.mockResolvedValue(
      initiateResult({
        errors: [],
        totpRegistrationId: 'reg-1',
        totpSecret: 'SECRET123',
      }),
    );

    await renderScreen();

    // The issuer prefix is not URI-encoded while the issuer query param is
    expect(screen.getByTestId('qr-value')).toHaveTextContent(
      'otpauth://totp/Blink Test:satoshi?secret=SECRET123&issuer=Blink%20Test',
    );
    expect(screen.getByTestId('copy-secret')).toHaveTextContent('SECRET123');
    expect(screen.getByText(/authenticator app/i)).toBeTruthy();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('navigates to validation with the registration id when Next is pressed', async () => {
    mockInitiate.mockResolvedValue(
      initiateResult({
        errors: [],
        totpRegistrationId: 'reg-1',
        totpSecret: 'SECRET123',
      }),
    );
    await renderScreen();

    await fireEvent.press(screen.getByText('Next'));

    expect(mockNavigate).toHaveBeenCalledWith('totpRegistrationValidate', {
      totpRegistrationId: 'reg-1',
    });
  });

  it("encodes the account name and falls back to 'blink' without a username", async () => {
    mockUseQuery.mockReturnValue({ data: { me: { id: 'u1', username: null } } });
    mockInitiate.mockResolvedValue(
      initiateResult({ errors: [], totpRegistrationId: 'reg-1', totpSecret: 'S' }),
    );

    await renderScreen();

    expect(screen.getByTestId('qr-value')).toHaveTextContent(
      'otpauth://totp/Blink Test:blink?secret=S&issuer=Blink%20Test',
    );
  });

  it("uses 'blink' when the query has no data yet", async () => {
    mockUseQuery.mockReturnValue({ data: undefined });
    mockInitiate.mockResolvedValue(
      initiateResult({ errors: [], totpRegistrationId: 'reg-1', totpSecret: 'S' }),
    );

    await renderScreen();

    expect(screen.getByTestId('qr-value')).toHaveTextContent(
      'otpauth://totp/Blink Test:blink?secret=S&issuer=Blink%20Test',
    );
  });

  it('URI-encodes a username with special characters', async () => {
    mockUseQuery.mockReturnValue({ data: { me: { id: 'u1', username: 'a b@c' } } });
    mockInitiate.mockResolvedValue(
      initiateResult({ errors: [], totpRegistrationId: 'reg-1', totpSecret: 'S' }),
    );

    await renderScreen();

    expect(screen.getByTestId('qr-value')).toHaveTextContent(
      'otpauth://totp/Blink Test:a%20b%40c?secret=S&issuer=Blink%20Test',
    );
  });

  it('alerts an error and keeps the spinner when no registration id comes back', async () => {
    mockInitiate.mockResolvedValue(
      initiateResult({
        errors: [{ message: 'nope' }],
        totpRegistrationId: null,
        totpSecret: 'SECRET123',
      }),
    );

    await renderScreen();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith('Error');
    expect(screen.queryByTestId('qr-value')).toBeNull();
    expect(screen.queryByText('Next')).toBeNull();
  });

  it('alerts an error when the mutation returns no data at all', async () => {
    mockInitiate.mockResolvedValue({ data: undefined });

    await renderScreen();

    expect(alertSpy).toHaveBeenCalledWith('Error');
    expect(screen.queryByTestId('qr-value')).toBeNull();
  });

  it('alerts an error and keeps the spinner when no secret comes back', async () => {
    mockInitiate.mockResolvedValue(
      initiateResult({ errors: [], totpRegistrationId: 'reg-1', totpSecret: null }),
    );

    await renderScreen();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith('Error');
    expect(screen.queryByTestId('qr-value')).toBeNull();
    expect(screen.queryByTestId('copy-secret')).toBeNull();
  });
});

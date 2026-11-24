import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardVerifyIdentityScreen } from '@app/screens/card-screen/onboarding/card-flow/card-verify-identity-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

const mockStartKyc = jest.fn();
const mockUseKycFlow = jest.fn();
let mockIsStartingKyc = false;

jest.mock('@app/hooks', () => ({
  useKycFlow: (params: unknown) => {
    mockUseKycFlow(params);
    return { startKyc: mockStartKyc, loading: mockIsStartingKyc };
  },
}));

const renderScreen = async () => {
  const screen = await render(
    <ContextForScreen>
      <CardVerifyIdentityScreen />
    </ContextForScreen>,
  );
  await act(async () => {});
  return screen;
};

describe('CardVerifyIdentityScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockIsStartingKyc = false;
  });

  it('explains that the card issuer has to verify who the user is', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('Verify your identity')).toBeTruthy();
    expect(
      getByText(
        'To activate your Blink Card, the card issuer must verify who you are (KYC). You will need:',
      ),
    ).toBeTruthy();
  });

  it('lists what the verification asks for', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('A government-issued ID')).toBeTruthy();
    expect(getByText('A selfie / liveness check')).toBeTruthy();
    expect(getByText('Proof of address')).toBeTruthy();
    expect(getByText('A few questions about you')).toBeTruthy();
  });

  it('prepares the card verification', async () => {
    await renderScreen();

    expect(mockUseKycFlow).toHaveBeenCalledWith({
      type: 'CARD',
      headerTitle: 'Verification',
    });
  });

  it('starts the verification on Continue', async () => {
    const { getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Continue'));
    });

    expect(mockStartKyc).toHaveBeenCalledTimes(1);
  });

  it('holds Continue while the verification is starting', async () => {
    mockIsStartingKyc = true;
    const { getByTestId, queryByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByTestId('Continue'));
    });

    expect(queryByText('Continue')).toBeNull();
    expect(getByTestId('Continue').props.accessibilityState).toMatchObject({ busy: true });
    expect(mockStartKyc).not.toHaveBeenCalled();
  });
});

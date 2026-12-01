import { loadLocale } from '@app/i18n/i18n-util.sync';
import { WelcomeOnboardScreen } from '@app/screens/card-screen/onboarding/card-flow/welcome-onboard-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

jest.mock('@react-native-community/blur', () => ({
  BlurView: 'BlurView',
}));

jest.mock('react-native-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

describe('WelcomeOnboardScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  it('renders without crashing', async () => {
    const { toJSON } = await render(
      <ContextForScreen>
        <WelcomeOnboardScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(toJSON()).toBeTruthy();
  });

  it('displays welcome title', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeOnboardScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText('Welcome onboard')).toBeTruthy();
  });

  it('displays subtitle', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeOnboardScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText(/To Blink Private/)).toBeTruthy();
  });

  it('displays body1 paragraph', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeOnboardScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(
      getByText(
        'Someone thought of you and suggested that we should invite you to Blink Private. Probably because you are an awesome Bitcoiner.',
      ),
    ).toBeTruthy();
  });

  it('displays body2 paragraph', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeOnboardScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(
      getByText(
        'Our goal for 2026 is to stuff the program with so much goodies that it will be obvious to renew next year.',
      ),
    ).toBeTruthy();
  });

  it("displays let's go button", async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeOnboardScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText("Let's go")).toBeTruthy();
  });

  it('navigates to cardOnboardingIntroducingScreen on button press', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeOnboardScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    const button = getByText("Let's go");
    await act(async () => {
      await fireEvent.press(button);
    });

    expect(mockNavigate).toHaveBeenCalledWith('cardOnboardingIntroducingScreen');
  });
});

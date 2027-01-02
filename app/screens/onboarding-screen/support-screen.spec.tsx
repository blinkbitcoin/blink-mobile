import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { OnboardingStackParamList } from '@app/navigation/stack-param-lists';
import { SupportOnboardingScreen } from '@app/screens/onboarding-screen';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import { fireEvent, render } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    openURL: jest.fn(),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    removeEventListener: jest.fn(),
    getInitialURL: jest.fn(),
    canOpenURL: jest.fn(),
  },
}));

const route: RouteProp<OnboardingStackParamList, 'supportScreen'> = {
  key: 'test-key',
  name: 'supportScreen',
  params: {
    canGoBack: true,
  },
};

const FEEDBACK_EMAIL_ADDRESS = 'feedback@blink.sv';

describe('SupportOnboardingScreen', () => {
  let LL: ReturnType<typeof i18nObject>;
  const mockAddListener = jest.fn(() => jest.fn());

  beforeEach(() => {
    (useNavigation as jest.Mock).mockReturnValue({
      addListener: mockAddListener,
    });
    mockAddListener.mockClear();

    loadLocale('en');
    LL = i18nObject('en');
  });

  it('renders title and description', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <SupportOnboardingScreen route={route} />
      </ContextForScreen>,
    );

    expect(getByText(LL.OnboardingScreen.supportScreen.title())).toBeTruthy();
    expect(
      getByText(LL.OnboardingScreen.supportScreen.description({ email: FEEDBACK_EMAIL_ADDRESS })),
    ).toBeTruthy();
    expect(getByText(FEEDBACK_EMAIL_ADDRESS)).toBeTruthy();
  });

  it('renders icon with correct testID', async () => {
    const { getByTestId } = await render(
      <ContextForScreen>
        <SupportOnboardingScreen route={route} />
      </ContextForScreen>,
    );

    expect(getByTestId('icon-support')).toBeTruthy();
  });

  it('calls navigation.replace when primary action is pressed', async () => {
    const mockReplace = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      replace: mockReplace,
      addListener: mockAddListener,
      navigate: mockReplace,
    });

    const { getByText } = await render(
      <ContextForScreen>
        <SupportOnboardingScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(getByText(LL.OnboardingScreen.supportScreen.primaryButton()));
    expect(mockReplace).toHaveBeenCalledWith('Primary');
  });
  describe('back navigation', () => {
    type BeforeRemoveHandler = (event: {
      data: { action: { type: string } };
      preventDefault: () => void;
    }) => void;

    const renderAndCaptureHandler = async () => {
      const unsubscribe = jest.fn();
      let handler: BeforeRemoveHandler | undefined;
      const addListener = jest.fn((event: string, listener: BeforeRemoveHandler) => {
        if (event === 'beforeRemove') handler = listener;
        return unsubscribe;
      });
      (useNavigation as jest.Mock).mockReturnValue({ navigate: jest.fn(), addListener });

      const utils = await render(
        <ContextForScreen>
          <SupportOnboardingScreen route={{ ...route, params: { canGoBack: false } }} />
        </ContextForScreen>,
      );

      return { ...utils, addListener, unsubscribe, getHandler: () => handler };
    };

    const fire = (handler: BeforeRemoveHandler | undefined, type: string) => {
      const preventDefault = jest.fn();
      handler?.({ data: { action: { type } }, preventDefault });
      return preventDefault;
    };

    it('blocks POP and GO_BACK but allows other removals when canGoBack is false', async () => {
      const { addListener, getHandler } = await renderAndCaptureHandler();

      expect(addListener).toHaveBeenCalledWith('beforeRemove', expect.any(Function));
      expect(fire(getHandler(), 'POP')).toHaveBeenCalledTimes(1);
      expect(fire(getHandler(), 'GO_BACK')).toHaveBeenCalledTimes(1);
      expect(fire(getHandler(), 'NAVIGATE')).not.toHaveBeenCalled();
    });

    it('removes the back-blocking listener on unmount when canGoBack is false', async () => {
      const { unmount, unsubscribe } = await renderAndCaptureHandler();

      expect(unsubscribe).not.toHaveBeenCalled();
      await unmount();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    ['canGoBack is true', route],
    ['there are no params', { key: 'test-key', name: 'supportScreen' as const }],
    ['canGoBack is missing', { ...route, params: {} }],
  ])('does not block back navigation when %s', async (_label, testRoute) => {
    const addListener = jest.fn(() => jest.fn());
    (useNavigation as jest.Mock).mockReturnValue({ navigate: jest.fn(), addListener });

    await render(
      <ContextForScreen>
        <SupportOnboardingScreen route={testRoute} />
      </ContextForScreen>,
    );

    expect(addListener).not.toHaveBeenCalled();
  });
});

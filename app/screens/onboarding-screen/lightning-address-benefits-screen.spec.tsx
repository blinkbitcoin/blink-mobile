import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { OnboardingStackParamList } from '@app/navigation/stack-param-lists';

import { LightningBenefitsScreen } from '@app/screens/onboarding-screen';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import { fireEvent, render } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const route: RouteProp<OnboardingStackParamList, 'lightningBenefits'> = {
  key: 'test-key',
  name: 'lightningBenefits',
  params: { onboarding: true },
};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

describe('LightningBenefitsScreen', () => {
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

  it('renders title and description', () => {
    const { getByText } = render(
      <ContextForScreen>
        <LightningBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    expect(getByText(LL.OnboardingScreen.lightningBenefits.title())).toBeTruthy();
    expect(
      getByText(LL.OnboardingScreen.lightningBenefits.staticAddressDescription()),
    ).toBeTruthy();
    expect(getByText(LL.OnboardingScreen.lightningBenefits.easyToShareDescription())).toBeTruthy();
    expect(getByText(LL.OnboardingScreen.lightningBenefits.blinkToolsDescription())).toBeTruthy();
  });

  it('renders icon with testID', () => {
    const { getByTestId } = render(
      <ContextForScreen>
        <LightningBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    expect(getByTestId('icon-lightning-address')).toBeTruthy();
  });

  it('navigates to setLightningAddress on primary button press', () => {
    const mockNavigate = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      addListener: mockAddListener,
    });

    const { getByText } = render(
      <ContextForScreen>
        <LightningBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    fireEvent.press(getByText(LL.OnboardingScreen.lightningBenefits.primaryButton()));
    expect(mockNavigate).toHaveBeenCalledWith('setLightningAddress', { onboarding: true });
  });

  it('navigates to supportScreen on secondary button press', () => {
    const mockNavigate = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      addListener: mockAddListener,
    });

    const { getByText } = render(
      <ContextForScreen>
        <LightningBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    fireEvent.press(getByText(LL.common.notNow()));
    expect(mockNavigate).toHaveBeenCalledWith('onboarding', { screen: 'supportScreen' });
  });

  it('renders both action buttons', () => {
    const { getByText } = render(
      <ContextForScreen>
        <LightningBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    expect(getByText(LL.OnboardingScreen.lightningBenefits.primaryButton())).toBeTruthy();
    expect(getByText(LL.common.notNow())).toBeTruthy();
  });
  describe('back navigation', () => {
    type BeforeRemoveHandler = (event: {
      data: { action: { type: string } };
      preventDefault: () => void;
    }) => void;

    const renderAndCaptureHandler = () => {
      const unsubscribe = jest.fn();
      let handler: BeforeRemoveHandler | undefined;
      const addListener = jest.fn((event: string, listener: BeforeRemoveHandler) => {
        if (event === 'beforeRemove') handler = listener;
        return unsubscribe;
      });
      (useNavigation as jest.Mock).mockReturnValue({ navigate: jest.fn(), addListener });

      const utils = render(
        <ContextForScreen>
          <LightningBenefitsScreen
            route={{ ...route, params: { onboarding: true, canGoBack: false } }}
          />
        </ContextForScreen>,
      );

      return { ...utils, addListener, unsubscribe, getHandler: () => handler };
    };

    const fire = (handler: BeforeRemoveHandler | undefined, type: string) => {
      const preventDefault = jest.fn();
      handler?.({ data: { action: { type } }, preventDefault });
      return preventDefault;
    };

    it('blocks POP and GO_BACK but allows other removals when canGoBack is false', () => {
      const { addListener, getHandler } = renderAndCaptureHandler();

      expect(addListener).toHaveBeenCalledWith('beforeRemove', expect.any(Function));
      expect(fire(getHandler(), 'POP')).toHaveBeenCalledTimes(1);
      expect(fire(getHandler(), 'GO_BACK')).toHaveBeenCalledTimes(1);
      expect(fire(getHandler(), 'NAVIGATE')).not.toHaveBeenCalled();
    });

    it('removes the back-blocking listener on unmount when canGoBack is false', () => {
      const { unmount, unsubscribe } = renderAndCaptureHandler();

      expect(unsubscribe).not.toHaveBeenCalled();
      unmount();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  it('does not block back navigation when canGoBack is true', () => {
    const addListener = jest.fn(() => jest.fn());
    (useNavigation as jest.Mock).mockReturnValue({ navigate: jest.fn(), addListener });

    render(
      <ContextForScreen>
        <LightningBenefitsScreen
          route={{ ...route, params: { onboarding: true, canGoBack: true } }}
        />
      </ContextForScreen>,
    );

    expect(addListener).not.toHaveBeenCalled();
  });

  it('does not block back navigation when canGoBack is missing', () => {
    const addListener = jest.fn(() => jest.fn());
    (useNavigation as jest.Mock).mockReturnValue({ navigate: jest.fn(), addListener });

    render(
      <ContextForScreen>
        <LightningBenefitsScreen route={{ ...route, params: { onboarding: true } }} />
      </ContextForScreen>,
    );

    expect(addListener).not.toHaveBeenCalled();
  });
});

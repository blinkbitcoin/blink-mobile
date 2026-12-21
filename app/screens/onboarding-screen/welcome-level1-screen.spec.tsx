import { useSettingsScreenQuery } from '@app/graphql/generated';
import { useLevel1DailyLimit } from '@app/hooks';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { OnboardingStackParamList } from '@app/navigation/stack-param-lists';
import { WelcomeLevel1Screen } from '@app/screens/onboarding-screen';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const route: RouteProp<OnboardingStackParamList, 'welcomeLevel1'> = {
  key: 'test-key',
  name: 'welcomeLevel1',
  params: {
    onboarding: true,
  },
};

const usernameMock = {
  loading: false,
  data: {
    me: {
      username: 'userexample',
    },
  },
};

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSettingsScreenQuery: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

jest.mock('@app/hooks', () => ({
  ...jest.requireActual('@app/hooks'),
  useLevel1DailyLimit: jest.fn(),
}));

describe('WelcomeLevel1Screen', () => {
  let LL: ReturnType<typeof i18nObject>;
  const mockAddListener = jest.fn(() => jest.fn());

  beforeEach(() => {
    (useSettingsScreenQuery as jest.Mock).mockReturnValue(usernameMock);
    (useLevel1DailyLimit as jest.Mock).mockReturnValue({ limit: '999' });
    (useNavigation as jest.Mock).mockReturnValue({
      addListener: mockAddListener,
    });
    mockAddListener.mockClear();

    loadLocale('en');
    LL = i18nObject('en');
  });

  it('Renders localized title and description lines', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeLevel1Screen route={route} />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(getByText(LL.OnboardingScreen.welcomeLevel1.title())).toBeTruthy();
    expect(getByText(LL.OnboardingScreen.welcomeLevel1.receiveBitcoinDescription())).toBeTruthy();
    // "999" is both the shared-mock backend value and the audited fallback
    expect(
      getByText(LL.OnboardingScreen.welcomeLevel1.dailyLimitDescription({ limit: '999' })),
    ).toBeTruthy();
    expect(getByText(LL.OnboardingScreen.welcomeLevel1.onchainDescription())).toBeTruthy();
  });

  it('Renders the daily limit provided by the backend hook', async () => {
    (useLevel1DailyLimit as jest.Mock).mockReturnValue({ limit: '1,500' });

    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeLevel1Screen route={route} />
      </ContextForScreen>,
    );

    expect(
      getByText(LL.OnboardingScreen.welcomeLevel1.dailyLimitDescription({ limit: '1,500' })),
    ).toBeTruthy();
  });

  it('Triggers primary action button with label', async () => {
    const mockReplace = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      replace: mockReplace,
      addListener: mockAddListener,
      navigate: mockReplace,
    });

    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeLevel1Screen route={route} />
      </ContextForScreen>,
    );
    await flushEffects();

    const primaryBtn = getByText(LL.common.next());
    await fireEvent.press(primaryBtn);
    expect(mockReplace).toHaveBeenCalledWith('onboarding', {
      screen: 'emailBenefits',
      params: {
        onboarding: true,
        hasUsername: true,
      },
    });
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
          <WelcomeLevel1Screen route={route} />
        </ContextForScreen>,
      );

      return { ...utils, addListener, unsubscribe, getHandler: () => handler };
    };

    const fire = (handler: BeforeRemoveHandler | undefined, type: string) => {
      const preventDefault = jest.fn();
      handler?.({ data: { action: { type } }, preventDefault });
      return preventDefault;
    };

    it('blocks POP and GO_BACK but allows other removals', async () => {
      const { addListener, getHandler } = await renderAndCaptureHandler();

      expect(addListener).toHaveBeenCalledWith('beforeRemove', expect.any(Function));
      expect(fire(getHandler(), 'POP')).toHaveBeenCalledTimes(1);
      expect(fire(getHandler(), 'GO_BACK')).toHaveBeenCalledTimes(1);
      expect(fire(getHandler(), 'NAVIGATE')).not.toHaveBeenCalled();
    });

    it('removes the back-blocking listener on unmount', async () => {
      const { unmount, unsubscribe } = await renderAndCaptureHandler();

      expect(unsubscribe).not.toHaveBeenCalled();
      await unmount();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  it('Passes hasUsername false when the user has no username', async () => {
    const mockNavigate = jest.fn();
    (useSettingsScreenQuery as jest.Mock).mockReturnValue({
      loading: false,
      data: { me: { username: null } },
    });
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      addListener: mockAddListener,
    });

    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeLevel1Screen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(getByText(LL.common.next()));
    expect(mockNavigate).toHaveBeenCalledWith('onboarding', {
      screen: 'emailBenefits',
      params: { onboarding: true, hasUsername: false },
    });
  });

  it('Passes hasUsername false while settings data is missing', async () => {
    const mockNavigate = jest.fn();
    (useSettingsScreenQuery as jest.Mock).mockReturnValue({
      loading: false,
      data: undefined,
    });
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      addListener: mockAddListener,
    });

    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeLevel1Screen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(getByText(LL.common.next()));
    expect(mockNavigate).toHaveBeenCalledWith('onboarding', {
      screen: 'emailBenefits',
      params: { onboarding: true, hasUsername: false },
    });
  });

  it('Shows a spinner instead of the Next label while settings are loading', async () => {
    (useSettingsScreenQuery as jest.Mock).mockReturnValue({
      loading: true,
      data: undefined,
    });

    await render(
      <ContextForScreen>
        <WelcomeLevel1Screen route={route} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(LL.common.next())).toBeNull();
    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
  });

  it('Shows the Next label without a spinner once settings have loaded', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <WelcomeLevel1Screen route={route} />
      </ContextForScreen>,
    );

    expect(getByText(LL.common.next())).toBeTruthy();
    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(0);
  });
});

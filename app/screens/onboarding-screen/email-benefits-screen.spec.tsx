import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { OnboardingStackParamList } from '@app/navigation/stack-param-lists';

import { EmailBenefitsScreen } from '@app/screens/onboarding-screen';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import { fireEvent, render } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const route: RouteProp<OnboardingStackParamList, 'emailBenefits'> = {
  key: 'email-benefits',
  name: 'emailBenefits',
  params: {
    onboarding: true,
    hasUsername: true,
  },
};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

describe('EmailBenefitsScreen', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    loadLocale('en');
    LL = i18nObject('en');
    jest.clearAllMocks();
  });

  it('Renders localized title and descriptions', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <EmailBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    expect(getByText(LL.OnboardingScreen.emailBenefits.title())).toBeTruthy();
    expect(getByText(LL.OnboardingScreen.emailBenefits.backupDescription())).toBeTruthy();
    expect(getByText(LL.OnboardingScreen.emailBenefits.supportDescription())).toBeTruthy();
    expect(getByText(LL.OnboardingScreen.emailBenefits.securityDescription())).toBeTruthy();
  });

  it('Renders primary and secondary buttons', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <EmailBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    expect(getByText(LL.OnboardingScreen.emailBenefits.primaryButton())).toBeTruthy();
    expect(getByText(LL.common.notNow())).toBeTruthy();
  });

  it('Triggers primary action and navigates to emailRegistrationInitiate', async () => {
    const mockNavigate = jest.fn();
    const mockAddListener = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      addListener: mockAddListener,
    });

    const { getByText } = await render(
      <ContextForScreen>
        <EmailBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(getByText(LL.OnboardingScreen.emailBenefits.primaryButton()));

    expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationInitiate', {
      onboarding: true,
      hasUsername: true,
    });
  });

  it('Triggers secondary action and navigates to supportScreen when username exists', async () => {
    const mockNavigate = jest.fn();
    const mockAddListener = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      addListener: mockAddListener,
    });

    const { getByText } = await render(
      <ContextForScreen>
        <EmailBenefitsScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(getByText(LL.common.notNow()));

    expect(mockNavigate).toHaveBeenCalledWith('onboarding', {
      screen: 'supportScreen',
    });
  });

  it('Triggers secondary action and navigates to lightningBenefits when no username', async () => {
    const mockNavigate = jest.fn();
    const mockAddListener = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      addListener: mockAddListener,
    });
    const mockRoute: RouteProp<OnboardingStackParamList, 'emailBenefits'> = {
      ...route,
      params: {
        ...route.params,
        hasUsername: false,
      },
    };

    const { getByText } = await render(
      <ContextForScreen>
        <EmailBenefitsScreen route={mockRoute} />
      </ContextForScreen>,
    );

    await fireEvent.press(getByText(LL.common.notNow()));

    expect(mockNavigate).toHaveBeenCalledWith('onboarding', {
      screen: 'lightningBenefits',
      params: { onboarding: true },
    });
  });
  it('Treats a missing hasUsername as no username', async () => {
    const mockNavigate = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      addListener: jest.fn(),
    });
    const routeWithoutUsername: RouteProp<OnboardingStackParamList, 'emailBenefits'> = {
      ...route,
      params: { onboarding: false },
    };

    const { getByText } = await render(
      <ContextForScreen>
        <EmailBenefitsScreen route={routeWithoutUsername} />
      </ContextForScreen>,
    );

    await fireEvent.press(getByText(LL.OnboardingScreen.emailBenefits.primaryButton()));
    await fireEvent.press(getByText(LL.common.notNow()));

    expect(mockNavigate).toHaveBeenNthCalledWith(1, 'emailRegistrationInitiate', {
      onboarding: false,
      hasUsername: false,
    });
    expect(mockNavigate).toHaveBeenNthCalledWith(2, 'onboarding', {
      screen: 'lightningBenefits',
      params: { onboarding: false },
    });
  });
});

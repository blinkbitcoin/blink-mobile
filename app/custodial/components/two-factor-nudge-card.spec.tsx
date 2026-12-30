import { TwoFactorNudgeCard } from '@app/custodial/components/two-factor-nudge-card';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@rn-vui/themed', () => {
  const colors = {
    textMuted: '#999',
    surfaceInteractive: '#f5f5f5',
    accent: '#007',
    textOnBackground: '#000',
    backgroundDefault: '#fff',
  };
  return {
    makeStyles: (fn: (theme: { colors: typeof colors }) => Record<string, object>) => () =>
      fn({ colors }),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement('Text', props, children),
    useTheme: () => ({ theme: { colors } }),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: () => null,
}));

jest.mock('@app/components/atomic/blink-icon-button', () => ({
  BlinkIconButton: ({ onPress }: { onPress: () => void }) =>
    React.createElement('Pressable', { onPress, testID: 'dismiss-button' }),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({ onPress, title }: { onPress: () => void; title: string }) =>
    React.createElement(
      'Pressable',
      { onPress, testID: 'cta-button' },
      React.createElement('Text', {}, title),
    ),
}));

const mockMarkPromptShown = jest.fn();
const mockDismissNudgeCard = jest.fn();
jest.mock('@app/custodial/providers/two-factor-enforcement', () => ({
  useTwoFactorEnforcement: () => ({
    markPromptShown: mockMarkPromptShown,
    dismissNudgeCard: mockDismissNudgeCard,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { close: () => 'Close' },
      TwoFactorEnforcement: {
        title: () => 'Set two-factor authentication',
        cardDescription: () => 'Protect your account from unauthorized access.',
        cardCta: () => 'Set',
      },
    },
  }),
}));

describe('TwoFactorNudgeCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the title, body and Set button', async () => {
    const { getByText } = await render(<TwoFactorNudgeCard />);

    expect(getByText('Set two-factor authentication')).toBeTruthy();
    expect(getByText('Protect your account from unauthorized access.')).toBeTruthy();
    expect(getByText('Set')).toBeTruthy();
  });

  it('reports itself as shown to the enforcement, which counts the impressions', async () => {
    await render(<TwoFactorNudgeCard />);

    expect(mockMarkPromptShown).toHaveBeenCalledTimes(1);
    /** The nudge has no reason to report: only the reminder bulletin carries one. */
    expect(mockMarkPromptShown).toHaveBeenCalledWith('home_card', undefined);
  });

  it('opens the setup from Set, telling it the card opened it', async () => {
    const { getByTestId } = await render(<TwoFactorNudgeCard />);

    await fireEvent.press(getByTestId('cta-button'));

    expect(mockNavigate).toHaveBeenCalledWith('twoFactorSetup', {
      origin: { prompt: 'home_card', reason: undefined },
    });
  });

  it("hands the X to the enforcement's dismissal", async () => {
    const { getByTestId } = await render(<TwoFactorNudgeCard />);

    await fireEvent.press(getByTestId('dismiss-button'));

    expect(mockDismissNudgeCard).toHaveBeenCalledTimes(1);
  });
});

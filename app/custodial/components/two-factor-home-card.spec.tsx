import { TwoFactorHomeCard } from '@app/custodial/components/two-factor-home-card';
import { TwoFactorPrompt, TwoFactorReminderReason } from '@app/types/two-factor-enforcement';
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
jest.mock('@app/custodial/providers/two-factor-enforcement', () => ({
  useTwoFactorEnforcement: () => ({ markPromptShown: mockMarkPromptShown }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { common: { close: () => 'Close' } } }),
}));

const onDismiss = jest.fn();

const renderCard = async (
  reason?: TwoFactorReminderReason,
  destination: 'twoFactorSetup' | 'totpRegistrationIntro' = 'twoFactorSetup',
) =>
  render(
    <TwoFactorHomeCard
      prompt={TwoFactorPrompt.ReminderBulletin}
      destination={destination}
      reason={reason}
      title="A title"
      text="A text"
      buttonLabel="Set it"
      onDismiss={onDismiss}
    />,
  );

describe('TwoFactorHomeCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the copy it is given', async () => {
    const { getByText } = await renderCard();

    expect(getByText('A title')).toBeTruthy();
    expect(getByText('A text')).toBeTruthy();
    expect(getByText('Set it')).toBeTruthy();
  });

  it('reports its prompt as shown, with the reason it is up for', async () => {
    await renderCard(TwoFactorReminderReason.NewAllTimeHigh);

    expect(mockMarkPromptShown).toHaveBeenCalledTimes(1);
    expect(mockMarkPromptShown).toHaveBeenCalledWith(
      TwoFactorPrompt.ReminderBulletin,
      TwoFactorReminderReason.NewAllTimeHigh,
    );
  });

  it('opens the setup from its button, telling it which prompt opened it and why', async () => {
    const { getByTestId } = await renderCard(TwoFactorReminderReason.FirstSessions);

    await fireEvent.press(getByTestId('cta-button'));

    expect(mockNavigate).toHaveBeenCalledWith('twoFactorSetup', {
      origin: {
        prompt: TwoFactorPrompt.ReminderBulletin,
        reason: TwoFactorReminderReason.FirstSessions,
      },
    });
  });

  it('opens the authenticator onboarding straight away when that is its destination', async () => {
    const { getByTestId } = await renderCard(undefined, 'totpRegistrationIntro');

    await fireEvent.press(getByTestId('cta-button'));

    expect(mockNavigate).toHaveBeenCalledWith('totpRegistrationIntro', {
      origin: { prompt: TwoFactorPrompt.ReminderBulletin, reason: undefined },
    });
  });

  it('hands the X to the dismissal it is given', async () => {
    const { getByTestId } = await renderCard();

    await fireEvent.press(getByTestId('dismiss-button'));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

import { BackupNudgeBanner } from '@app/components/backup-nudge-banner';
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

jest.mock('@app/utils/testProps', () => ({
  testProps: (id: string) => ({ testID: id }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { close: () => 'Close' },
      BackupNudge: {
        title: () => 'Your funds are at risk',
        description: () => 'Secure your wallet now. It only takes a minute.',
        cta: () => 'Secure wallet',
      },
    },
  }),
}));

describe('BackupNudgeBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders title and description', async () => {
    const { getByText } = await render(<BackupNudgeBanner onDismiss={jest.fn()} />);

    expect(getByText('Your funds are at risk')).toBeTruthy();
    expect(getByText('Secure your wallet now. It only takes a minute.')).toBeTruthy();
  });

  it('renders CTA button with correct label', async () => {
    const { getByText } = await render(<BackupNudgeBanner onDismiss={jest.fn()} />);

    expect(getByText('Secure wallet')).toBeTruthy();
  });

  it('calls onDismiss when dismiss button pressed', async () => {
    const onDismiss = jest.fn();
    const { getByTestId } = await render(<BackupNudgeBanner onDismiss={onDismiss} />);

    await fireEvent.press(getByTestId('dismiss-button'));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('navigates to backup method screen on CTA press', async () => {
    const { getByTestId } = await render(<BackupNudgeBanner onDismiss={jest.fn()} />);

    await fireEvent.press(getByTestId('cta-button'));

    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupMethod');
  });
});

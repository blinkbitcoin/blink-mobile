import { BackupNudgeModal } from '@app/components/backup-nudge-modal';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@rn-vui/themed', () => {
  const colors = {
    textPrimary: '#ccc',
    textMuted: '#999',
    surfaceInteractive: '#f5f5f5',
    accent: '#fc5805',
    textOnBackground: '#000',
    backgroundDefault: '#fff',
  };
  return {
    makeStyles: (fn: (...args: unknown[]) => Record<string, object>) => (props?: unknown) =>
      fn({ colors }, props ?? {}),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement('Text', props, children),
    useTheme: () => ({ theme: { colors, mode: 'light' } }),
  };
});

const mockBlinkIcon = jest.fn<null, [Record<string, unknown>]>(() => null);

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: Record<string, unknown>) => {
    mockBlinkIcon(props);
    return null;
  },
}));

jest.mock('@app/components/atomic/blink-icon-button', () => ({
  BlinkIconButton: ({ onPress }: { onPress: () => void }) =>
    React.createElement('Pressable', { onPress, testID: 'close-button' }),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({ onPress, title }: { onPress: () => void; title: string }) =>
    React.createElement(
      'Pressable',
      { onPress, testID: 'secure-button' },
      React.createElement('Text', {}, title),
    ),
}));

jest.mock('@app/components/atomic/blink-secondary-button', () => ({
  BlinkSecondaryButton: () => null,
}));

jest.mock('react-native-modal', () => {
  const MockModal = ({ children, isVisible }: { children: React.ReactNode; isVisible: boolean }) =>
    isVisible ? React.createElement('View', { testID: 'modal' }, children) : null;
  MockModal.displayName = 'MockModal';
  return MockModal;
});

jest.mock('@app/utils/testProps', () => ({
  testProps: (id: string) => ({ testID: id }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      BackupNudge: {
        modalTitle: () => 'Secure your funds',
        modalDescription: () =>
          'We highly recommend you backup your wallet to prevent a complete loss of funds in case you lose this device.',
        secureMe: () => 'Secure wallet',
      },
    },
  }),
}));

describe('BackupNudgeModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders when visible', async () => {
    const { getByTestId } = await render(<BackupNudgeModal isVisible={true} onClose={jest.fn()} />);

    expect(getByTestId('modal')).toBeTruthy();
  });

  it('does not render when not visible', async () => {
    const { queryByTestId } = await render(
      <BackupNudgeModal isVisible={false} onClose={jest.fn()} />,
    );

    expect(queryByTestId('modal')).toBeNull();
  });

  it('renders title and description', async () => {
    const { getByText } = await render(<BackupNudgeModal isVisible={true} onClose={jest.fn()} />);

    expect(getByText('Secure your funds')).toBeTruthy();
    expect(
      getByText(
        'We highly recommend you backup your wallet to prevent a complete loss of funds in case you lose this device.',
      ),
    ).toBeTruthy();
  });

  it('renders secure wallet button', async () => {
    const { getByText } = await render(<BackupNudgeModal isVisible={true} onClose={jest.fn()} />);

    expect(getByText('Secure wallet')).toBeTruthy();
  });

  it('navigates to the backup method screen without dismissing on button press', async () => {
    const onClose = jest.fn();
    const { getByTestId } = await render(<BackupNudgeModal isVisible={true} onClose={onClose} />);

    await fireEvent.press(getByTestId('secure-button'));

    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupMethod');
    // Starting the backup flow is not finishing it: a user who backs out of the
    // backup screen must be nudged again rather than get the cooldown.
    expect(onClose).not.toHaveBeenCalled();
  });

  // The close affordance is CustomModal's own TouchableOpacity around a "close"
  // BlinkIcon, which this suite mocks away - hence matching the touchable's host
  // View (accessible, with an onClick handler). This is the path the original bug
  // report could not escape, so it stays covered here.
  it('dismisses on close button press', async () => {
    const onClose = jest.fn();
    const view = await render(<BackupNudgeModal isVisible={true} onClose={onClose} />);

    const [closeTouchable] = view.container.queryAll(
      (node) =>
        node.type === 'View' &&
        node.props.accessible === true &&
        typeof node.props.onClick === 'function',
    );
    await fireEvent.press(closeTouchable);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('uses primary color for warning icon', async () => {
    await render(<BackupNudgeModal isVisible={true} onClose={jest.fn()} />);

    expect(mockBlinkIcon).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'warning',
        size: 52,
        color: '#fc5805',
      }),
    );
  });
});

import { AppUpdateModal } from '@app/components/app-update/app-update';
import { UpdatePrompt } from '@app/components/app-update/app-update.logic';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('@rn-vui/themed', () => {
  const colors = {
    textPrimary: '#ccc',
    textMuted: '#999',
    surfaceInteractive: '#f5f5f5',
    accent: '#fc5805',
    warning: '#e18e02',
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

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, color }: { name: string; color: string }) =>
    React.createElement('Icon', { testID: `icon-${name}`, color }),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({ onPress, title }: { onPress: () => void; title: string }) =>
    React.createElement(
      'Pressable',
      { onPress, testID: 'primary-button' },
      React.createElement('Text', {}, title),
    ),
}));

jest.mock('@app/components/atomic/blink-secondary-button', () => ({
  BlinkSecondaryButton: ({ onPress, title }: { onPress: () => void; title: string }) =>
    React.createElement(
      'Pressable',
      { onPress, testID: 'secondary-button' },
      React.createElement('Text', {}, title),
    ),
}));

jest.mock('react-native-modal', () => {
  const MockModal = ({
    children,
    isVisible,
    onBackButtonPress,
  }: {
    children: React.ReactNode;
    isVisible: boolean;
    onBackButtonPress?: () => void;
  }) =>
    isVisible
      ? React.createElement(
          'View',
          { testID: 'modal', onBackButtonPress, hasBack: Boolean(onBackButtonPress) },
          children,
        )
      : null;
  MockModal.displayName = 'MockModal';
  return MockModal;
});

jest.mock('@app/utils/testProps', () => ({
  testProps: (id: string) => ({ testID: id }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { later: () => 'Later' },
      AppUpdate: {
        title: () => 'New version available',
        optionalDescription: () => 'We recommend you upgrade to the latest version.',
        versionNotSupported: () => 'This mobile version is no longer supported.',
        dismissModalTimes: ({ times }: { times: string }) => `You can dismiss this modal ${times}`,
        twoMoreTimes: () => '2 more times',
        dismissLast: () => 'This is the last time you can dismiss this.',
        updateNow: () => 'Update now',
      },
    },
  }),
}));

type Props = React.ComponentProps<typeof AppUpdateModal>;

const renderModal = async (props: Partial<Props> = {}) => {
  const all: Props = {
    prompt: UpdatePrompt.Optional,
    isVisible: true,
    isDismissible: true,
    remainingDismissals: 0,
    onDismiss: jest.fn(),
    onUpdate: jest.fn(),
    ...props,
  };
  return { ...(await render(<AppUpdateModal {...all} />)), props: all };
};

describe('AppUpdateModal', () => {
  it('shows the optional update with an accent caret-up icon, Update now and Later', async () => {
    const { getByText, getByTestId, queryByTestId, props } = await renderModal();

    expect(getByTestId('icon-caret-up-circle').props.color).toBe('#fc5805');
    expect(queryByTestId('icon-warning')).toBeNull();
    expect(getByText('New version available')).toBeTruthy();
    expect(getByText('We recommend you upgrade to the latest version.')).toBeTruthy();
    expect(getByTestId('icon-close')).toBeTruthy();

    await fireEvent.press(getByTestId('primary-button'));
    expect(props.onUpdate).toHaveBeenCalled();
    await fireEvent.press(getByText('Later'));
    expect(props.onDismiss).toHaveBeenCalled();
  });

  it('shows the mandatory update with a warning icon and the count in bold', async () => {
    const { getByText, getByTestId, queryByTestId } = await renderModal({
      prompt: UpdatePrompt.Mandatory,
      remainingDismissals: 2,
    });

    expect(getByTestId('icon-warning').props.color).toBe('#e18e02');
    expect(queryByTestId('icon-caret-up-circle')).toBeNull();
    expect(getByText('New version available')).toBeTruthy();
    expect(
      getByText(
        'This mobile version is no longer supported. You can dismiss this modal 2 more times',
      ),
    ).toBeTruthy();
    expect(getByText('2 more times').props.bold).toBe(true);
  });

  it('says the last dismissal on the last one', async () => {
    const { getByText } = await renderModal({
      prompt: UpdatePrompt.Mandatory,
      remainingDismissals: 1,
    });
    expect(
      getByText(
        'This mobile version is no longer supported. This is the last time you can dismiss this.',
      ),
    ).toBeTruthy();
  });

  it('takes no close and offers no Later once the grace is spent', async () => {
    const { queryByTestId, queryByText, getByTestId, getByText } = await renderModal({
      prompt: UpdatePrompt.Mandatory,
      isDismissible: false,
      remainingDismissals: 0,
    });

    expect(queryByTestId('icon-close')).toBeNull();
    expect(queryByText('Later')).toBeNull();
    expect(getByTestId('modal').props.hasBack).toBe(false);
    expect(getByText('This mobile version is no longer supported.')).toBeTruthy();
    expect(queryByText(/dismiss/)).toBeNull();
  });

  it('renders nothing while not visible', async () => {
    const { queryByTestId } = await renderModal({ isVisible: false });
    expect(queryByTestId('modal')).toBeNull();
  });
});

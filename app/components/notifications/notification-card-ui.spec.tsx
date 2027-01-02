import { NotificationCardUI } from '@app/components/notifications/notification-card-ui';
import { fireEvent, render } from '@testing-library/react-native';
import type * as React from 'react';
import { Text as ReactNativeText, StyleSheet, TouchableOpacity, View } from 'react-native';
import type { TestInstance } from 'test-renderer';

jest.mock('@rn-vui/themed', () => {
  return {
    Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
    useTheme: () => ({
      theme: {
        colors: {
          accent: 'accent',
          surfaceInteractive: 'surfaceInteractive',
          textMuted: 'textMuted',
          textOnBackground: 'textOnBackground',
          backgroundDefault: 'backgroundDefault',
          textOnAccent: 'textOnAccent',
        },
      },
    }),
    /** The real styles, run on sentinel colours: backgroundDefault and textOnAccent share
     *  a value in the palette, so only distinct names show which one a style picked. */
    makeStyles: (factory: (theme: { colors: Record<string, string> }) => object) => () =>
      factory({
        colors: {
          accent: 'accent',
          surfaceInteractive: 'surfaceInteractive',
          textMuted: 'textMuted',
          textOnBackground: 'textOnBackground',
          backgroundDefault: 'backgroundDefault',
          textOnAccent: 'textOnAccent',
        },
      }),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, ...props }: { name: string }) => (
    <View {...props} testID={`blink-icon-${name}`} />
  ),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { common: { close: () => 'Close' } } }),
}));

jest.mock('@app/components/atomic/blink-icon-button', () => ({
  BlinkIconButton: ({
    name,
    onPress,
    accessibilityLabel,
  }: {
    name: string;
    onPress?: () => void;
    accessibilityLabel?: string;
  }) => (
    <TouchableOpacity
      testID={`icon-button-${name}`}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
    />
  ),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({
    title,
    onPress,
    titleStyle,
  }: {
    title: string;
    onPress?: () => void;
    titleStyle?: object;
  }) => (
    <TouchableOpacity testID="primary-button" onPress={onPress}>
      <ReactNativeText style={titleStyle}>{title}</ReactNativeText>
    </TouchableOpacity>
  ),
}));

/** The one touchable (a host view that takes the touch responder), if any. */
const queryTouchable = (container: TestInstance) => {
  const touchables = container.queryAll(
    (node) => typeof node.props.onResponderRelease === 'function',
  );
  expect(touchables.length).toBeLessThanOrEqual(1);
  return touchables[0] ?? null;
};

const defaultProps = {
  title: 'Test Title',
  text: 'Test Body',
  action: jest.fn(() => Promise.resolve()),
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('NotificationCardUI', () => {
  it('renders title and body', async () => {
    const { getByText } = await render(<NotificationCardUI {...defaultProps} />);

    expect(getByText('Test Title')).toBeTruthy();
    expect(getByText('Test Body')).toBeTruthy();
  });

  it('styles the title with the themed bold preset so it outranks the body', async () => {
    const { getByText } = await render(<NotificationCardUI {...defaultProps} />);

    expect(getByText('Test Title').props).toMatchObject({ type: 'p3', bold: true });
    expect(getByText('Test Body').props).toMatchObject({ type: 'p3' });
    expect(getByText('Test Body').props.bold).toBeUndefined();
  });

  it('renders icon when provided', async () => {
    const { queryByTestId } = await render(<NotificationCardUI {...defaultProps} icon="warning" />);

    expect(queryByTestId('blink-icon-warning')).toBeTruthy();
  });

  it('does not render icon when not provided', async () => {
    const { queryByTestId } = await render(<NotificationCardUI {...defaultProps} />);

    expect(queryByTestId('blink-icon-warning')).toBeNull();
  });

  it('renders close button when dismissAction is provided', async () => {
    const dismissAction = jest.fn();
    const { queryByTestId } = await render(
      <NotificationCardUI {...defaultProps} dismissAction={dismissAction} />,
    );

    expect(queryByTestId('icon-button-close')?.props.accessibilityLabel).toBe('Close');
  });

  it('does not render close button when dismissAction is not provided', async () => {
    const { queryByTestId } = await render(<NotificationCardUI {...defaultProps} />);

    expect(queryByTestId('icon-button-close')).toBeNull();
  });

  it('renders button with label when buttonLabel is provided', async () => {
    const { getByText, queryByTestId } = await render(
      <NotificationCardUI {...defaultProps} buttonLabel="Learn more" />,
    );

    expect(queryByTestId('primary-button')).toBeTruthy();
    expect(getByText('Learn more')).toBeTruthy();
  });

  it('labels the accent button in textOnAccent', async () => {
    const { getByText } = await render(
      <NotificationCardUI {...defaultProps} buttonLabel="Learn more" />,
    );

    expect(StyleSheet.flatten(getByText('Learn more').props.style).color).toBe('textOnAccent');
  });

  it('does not render button when buttonLabel is not provided', async () => {
    const { queryByTestId } = await render(<NotificationCardUI {...defaultProps} />);

    expect(queryByTestId('primary-button')).toBeNull();
  });

  it('calls action when button is pressed', async () => {
    const action = jest.fn(() => Promise.resolve());
    const { getByTestId } = await render(
      <NotificationCardUI {...defaultProps} action={action} buttonLabel="Click me" />,
    );

    await fireEvent.press(getByTestId('primary-button'));
    expect(action).toHaveBeenCalled();
  });

  it('calls dismissAction when close button is pressed', async () => {
    const dismissAction = jest.fn();
    const { getByTestId } = await render(
      <NotificationCardUI {...defaultProps} dismissAction={dismissAction} />,
    );

    await fireEvent.press(getByTestId('icon-button-close'));
    expect(dismissAction).toHaveBeenCalled();
  });

  it('renders loading state', async () => {
    const { queryByText, queryByTestId } = await render(
      <NotificationCardUI {...defaultProps} loading={true} />,
    );

    expect(queryByText('Test Title')).toBeNull();
    expect(queryByTestId('primary-button')).toBeNull();
  });

  it('renders button and icon together', async () => {
    const { getByText, queryByTestId } = await render(
      <NotificationCardUI {...defaultProps} icon="bell" buttonLabel="Go to settings" />,
    );

    expect(queryByTestId('blink-icon-bell')).toBeTruthy();
    expect(queryByTestId('primary-button')).toBeTruthy();
    expect(getByText('Go to settings')).toBeTruthy();
  });

  it('renders an inert card without action: title and body but no touchable container', async () => {
    const screen = await render(<NotificationCardUI title="Test Title" text="Test Body" />);

    expect(screen.getByText('Test Title')).toBeTruthy();
    expect(screen.getByText('Test Body')).toBeTruthy();
    expect(queryTouchable(screen.container)).toBeNull();
  });

  it('renders no button without action, even when a buttonLabel is passed', async () => {
    const { queryByTestId } = await render(
      <NotificationCardUI title="Test Title" text="Test Body" buttonLabel="Click me" />,
    );

    expect(queryByTestId('primary-button')).toBeNull();
  });

  it('keeps the touchable container when action is present', async () => {
    const screen = await render(<NotificationCardUI {...defaultProps} />);

    expect(queryTouchable(screen.container)).toBeTruthy();
  });
});

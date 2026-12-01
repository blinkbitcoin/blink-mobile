import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

const mockUseIsFocused = jest.fn(() => true);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockUseIsFocused(),
}));

import { NotificationBadge } from '@app/components/notification-badge';

type BadgeProps = React.ComponentProps<typeof NotificationBadge>;

const renderBadge = (props: BadgeProps) =>
  render(
    <ThemeProvider theme={theme}>
      <NotificationBadge {...props} />
    </ThemeProvider>,
  );

// The badge only appears after the bounce-in delay of 300 ms.
const passBounceDelay = () =>
  act(() => {
    jest.advanceTimersByTime(300);
  });

const rootStyle = (root: ReturnType<ReturnType<typeof render>['toJSON']>) => {
  if (!root || Array.isArray(root)) throw new Error('expected a single root node');
  return StyleSheet.flatten(root.props.style);
};

beforeEach(() => {
  jest.useFakeTimers();
  mockUseIsFocused.mockReturnValue(true);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('NotificationBadge', () => {
  it('renders nothing when not visible, which is the default', () => {
    const { toJSON } = renderBadge({});
    passBounceDelay();

    expect(toJSON()).toBeNull();
  });

  it('renders nothing while the screen is not focused', () => {
    mockUseIsFocused.mockReturnValue(false);
    const { toJSON } = renderBadge({ visible: true });
    passBounceDelay();

    expect(toJSON()).toBeNull();
  });

  it('waits for the bounce delay before appearing', () => {
    const { toJSON } = renderBadge({ visible: true });

    act(() => {
      jest.advanceTimersByTime(299);
    });
    expect(toJSON()).toBeNull();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(toJSON()).not.toBeNull();
  });

  it('renders a dot with the default size and offsets when there is no text', () => {
    const { toJSON, queryByText } = renderBadge({ visible: true });
    passBounceDelay();

    const root = toJSON();
    expect(rootStyle(root)).toMatchObject({
      position: 'absolute',
      top: -5,
      right: -4,
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: light.black,
    });
    expect(root && !Array.isArray(root) && root.props.pointerEvents).toBe('none');
    expect(root && !Array.isArray(root) && root.children).toBeNull();
    expect(queryByText(/./)).toBeNull();
  });

  it('renders a dot when the text is only whitespace', () => {
    const { toJSON, queryByText } = renderBadge({ visible: true, text: '   ' });
    passBounceDelay();

    expect(rootStyle(toJSON()).width).toBe(12);
    expect(queryByText('   ')).toBeNull();
  });

  it('renders a dot with custom size, offsets and extra style', () => {
    const { toJSON } = renderBadge({
      visible: true,
      size: 20,
      top: 1,
      right: 2,
      style: { opacity: 0.4 },
    });
    passBounceDelay();

    expect(rootStyle(toJSON())).toMatchObject({
      top: 1,
      right: 2,
      width: 20,
      height: 20,
      borderRadius: 10,
      opacity: 0.4,
    });
  });

  it('renders a pill with the text on one truncated line', () => {
    const { toJSON, getByText } = renderBadge({ visible: true, text: '12' });
    passBounceDelay();

    expect(rootStyle(toJSON())).toMatchObject({
      top: -5,
      right: -4,
      minWidth: 12,
      height: 12,
      maxWidth: 48,
      paddingHorizontal: 6,
      borderRadius: 6,
    });
    const label = getByText('12');
    expect(label.props.numberOfLines).toBe(1);
    expect(label.props.ellipsizeMode).toBe('tail');
    expect(StyleSheet.flatten(label.props.style)).toMatchObject({
      color: light.white,
      fontSize: 11,
      fontWeight: '700',
    });
  });

  it('renders a pill with custom size, max width and extra style', () => {
    const { toJSON } = renderBadge({
      visible: true,
      text: 'New',
      size: 18,
      maxWidth: 80,
      style: { opacity: 0.4 },
    });
    passBounceDelay();

    expect(rootStyle(toJSON())).toMatchObject({
      minWidth: 18,
      height: 18,
      maxWidth: 80,
      borderRadius: 9,
      opacity: 0.4,
    });
  });

  it('disappears again when it stops being visible', () => {
    const { toJSON, rerender } = renderBadge({ visible: true, text: '1' });
    passBounceDelay();
    expect(toJSON()).not.toBeNull();

    rerender(
      <ThemeProvider theme={theme}>
        <NotificationBadge visible={false} text="1" />
      </ThemeProvider>,
    );

    expect(toJSON()).toBeNull();
  });
});

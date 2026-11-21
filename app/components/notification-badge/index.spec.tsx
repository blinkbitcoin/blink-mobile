import { light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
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

const renderBadge = async (props: BadgeProps) =>
  render(
    <ThemeProvider theme={theme}>
      <NotificationBadge {...props} />
    </ThemeProvider>,
  );

// The badge only appears after the bounce-in delay of 300 ms.
const passBounceDelay = async () =>
  act(() => {
    jest.advanceTimersByTime(300);
  });

const rootStyle = (root: ReturnType<Awaited<ReturnType<typeof render>>['toJSON']>) => {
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
  it('renders nothing when not visible, which is the default', async () => {
    const { toJSON } = await renderBadge({});
    await passBounceDelay();

    expect(toJSON()).toBeNull();
  });

  it('renders nothing while the screen is not focused', async () => {
    mockUseIsFocused.mockReturnValue(false);
    const { toJSON } = await renderBadge({ visible: true });
    await passBounceDelay();

    expect(toJSON()).toBeNull();
  });

  it('waits for the bounce delay before appearing', async () => {
    const { toJSON } = await renderBadge({ visible: true });

    await act(() => {
      jest.advanceTimersByTime(299);
    });
    expect(toJSON()).toBeNull();

    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(toJSON()).not.toBeNull();
  });

  it('renders a dot with the default size and offsets when there is no text', async () => {
    const { toJSON, queryByText } = await renderBadge({ visible: true });
    await passBounceDelay();

    const root = toJSON();
    expect(rootStyle(root)).toMatchObject({
      position: 'absolute',
      top: -5,
      right: -4,
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: light.textOnBackground,
    });
    expect(root && !Array.isArray(root) && root.props.pointerEvents).toBe('none');
    expect(root && !Array.isArray(root) && root.children).toEqual([]);
    expect(queryByText(/./)).toBeNull();
  });

  it('renders a dot when the text is only whitespace', async () => {
    const { toJSON, queryByText } = await renderBadge({ visible: true, text: '   ' });
    await passBounceDelay();

    expect(rootStyle(toJSON()).width).toBe(12);
    expect(queryByText('   ')).toBeNull();
  });

  it('renders a dot with custom size, offsets and extra style', async () => {
    const { toJSON } = await renderBadge({
      visible: true,
      size: 20,
      top: 1,
      right: 2,
      style: { opacity: 0.4 },
    });
    await passBounceDelay();

    expect(rootStyle(toJSON())).toMatchObject({
      top: 1,
      right: 2,
      width: 20,
      height: 20,
      borderRadius: 10,
      opacity: 0.4,
    });
  });

  it('renders a pill with the text on one truncated line', async () => {
    const { toJSON, getByText } = await renderBadge({ visible: true, text: '12' });
    await passBounceDelay();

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
      color: light.backgroundDefault,
      fontSize: 11,
      fontFamily: fonts.bold,
    });
  });

  it('renders a pill with custom size, max width and extra style', async () => {
    const { toJSON } = await renderBadge({
      visible: true,
      text: 'New',
      size: 18,
      maxWidth: 80,
      style: { opacity: 0.4 },
    });
    await passBounceDelay();

    expect(rootStyle(toJSON())).toMatchObject({
      minWidth: 18,
      height: 18,
      maxWidth: 80,
      borderRadius: 9,
      opacity: 0.4,
    });
  });

  it('disappears again when it stops being visible', async () => {
    const { toJSON, rerender } = await renderBadge({ visible: true, text: '1' });
    await passBounceDelay();
    expect(toJSON()).not.toBeNull();

    await rerender(
      <ThemeProvider theme={theme}>
        <NotificationBadge visible={false} text="1" />
      </ThemeProvider>,
    );

    expect(toJSON()).toBeNull();
  });
});

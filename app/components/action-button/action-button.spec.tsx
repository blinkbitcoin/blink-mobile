import { ActionButton } from '@app/components/action-button';
import { fireEvent, render } from '@testing-library/react-native';
import type * as React from 'react';
import { Text as ReactNativeText } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  return {
    Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
    useTheme: () => ({
      theme: {
        colors: {
          accent: 'accent',
          surfaceInteractive: 'surfaceInteractive',
          surfacePressed: 'surfacePressed',
          textOnBackground: 'textOnBackground',
        },
      },
    }),
    makeStyles: (factory: (theme: { colors: Record<string, string> }) => unknown) => () =>
      factory({
        colors: {
          accent: 'accent',
          surfaceInteractive: 'surfaceInteractive',
          surfacePressed: 'surfacePressed',
          textOnBackground: 'textOnBackground',
        },
      }),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => {
  const { View: RNView } = jest.requireActual('react-native');
  return {
    BlinkIcon: ({ name }: { name: string }) => <RNView testID={`icon-${name}`} />,
  };
});

describe('ActionButton', () => {
  const defaultProps = {
    label: 'Copy',
    icon: 'copy-paste' as const,
    onPress: jest.fn(),
    accessibilityHint: 'Copy to clipboard',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders label and icon', async () => {
    const { getByText, getByTestId } = await render(<ActionButton {...defaultProps} />);

    expect(getByText('Copy')).toBeTruthy();
    expect(getByTestId('icon-copy-paste')).toBeTruthy();
  });

  it('calls onPress when pressed', async () => {
    const { getByText } = await render(<ActionButton {...defaultProps} />);

    await fireEvent.press(getByText('Copy'));

    expect(defaultProps.onPress).toHaveBeenCalledTimes(1);
  });

  it('sets accessibilityHint and role', async () => {
    const { getByRole } = await render(<ActionButton {...defaultProps} />);

    const button = getByRole('button');
    expect(button.props.accessibilityHint).toBe('Copy to clipboard');
  });

  it('renders different icons based on prop', async () => {
    const { getByTestId } = await render(
      <ActionButton {...defaultProps} icon="share" label="Share" />,
    );

    expect(getByTestId('icon-share')).toBeTruthy();
  });

  it('paints the resting background until pressed, then the pressed one', async () => {
    const { getByRole } = await render(<ActionButton {...defaultProps} />);

    // The host view only carries the style Pressable resolved for its current pressed
    // state, so drive Pressability into the pressed state with a responder grant.
    const button = getByRole('button');
    const touchEvent = (registrationName: string) => ({
      nativeEvent: {
        changedTouches: [],
        identifier: 0,
        locationX: 0,
        locationY: 0,
        pageX: 0,
        pageY: 0,
        target: 0,
        timestamp: Date.now(),
        touches: [],
      },
      currentTarget: { measure: () => {} },
      persist: () => {},
      dispatchConfig: { registrationName },
    });

    expect(button.props.style).toEqual([
      expect.objectContaining({ backgroundColor: 'surfaceInteractive', borderRadius: 12 }),
      false,
      false,
    ]);

    await fireEvent(button, 'responderGrant', touchEvent('onResponderGrant'));

    expect(button.props.style).toEqual([
      expect.objectContaining({ backgroundColor: 'surfaceInteractive' }),
      { backgroundColor: 'surfacePressed' },
      false,
    ]);
  });

  it('styles the label with the theme text colour', async () => {
    const { getByText } = await render(<ActionButton {...defaultProps} />);

    expect(getByText('Copy')).toHaveStyle({ color: 'textOnBackground', fontSize: 14 });
  });

  it('ignores presses and reports itself disabled while disabled', async () => {
    const { getByRole, getByText } = await render(<ActionButton {...defaultProps} disabled />);

    await fireEvent.press(getByText('Copy'));

    expect(defaultProps.onPress).not.toHaveBeenCalled();
    expect(getByRole('button').props.accessibilityState).toEqual({
      disabled: true,
      busy: false,
    });
  });

  it('shows progress instead of the icon while loading, and takes no presses', async () => {
    const { getByRole, getByText, getByTestId, queryByTestId } = await render(
      <ActionButton {...defaultProps} loading />,
    );

    await fireEvent.press(getByText('Copy'));

    expect(defaultProps.onPress).not.toHaveBeenCalled();
    expect(getByTestId('Copy-loading')).toBeTruthy();
    expect(queryByTestId('icon-copy-paste')).toBeNull();
    expect(getByRole('button').props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });
  });

  it('keeps the label to one line so long translations ellipsize', async () => {
    const { getByText } = await render(<ActionButton {...defaultProps} />);

    expect(getByText('Copy').props.numberOfLines).toBe(1);
  });
});

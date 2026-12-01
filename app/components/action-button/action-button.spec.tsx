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
          primary: 'primary',
          grey5: 'grey5',
          grey6: 'grey6',
          black: 'black',
        },
      },
    }),
    makeStyles: (factory: (theme: { colors: Record<string, string> }) => unknown) => () =>
      factory({
        colors: { primary: 'primary', grey5: 'grey5', grey6: 'grey6', black: 'black' },
      }),
  };
});

jest.mock('@app/components/atomic/galoy-icon', () => {
  const { View: RNView } = jest.requireActual('react-native');
  return {
    GaloyIcon: ({ name }: { name: string }) => <RNView testID={`icon-${name}`} />,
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

  it('renders label and icon', () => {
    const { getByText, getByTestId } = render(<ActionButton {...defaultProps} />);

    expect(getByText('Copy')).toBeTruthy();
    expect(getByTestId('icon-copy-paste')).toBeTruthy();
  });

  it('calls onPress when pressed', () => {
    const { getByText } = render(<ActionButton {...defaultProps} />);

    fireEvent.press(getByText('Copy'));

    expect(defaultProps.onPress).toHaveBeenCalledTimes(1);
  });

  it('sets accessibilityHint and role', () => {
    const { getByRole } = render(<ActionButton {...defaultProps} />);

    const button = getByRole('button');
    expect(button.props.accessibilityHint).toBe('Copy to clipboard');
  });

  it('renders different icons based on prop', () => {
    const { getByTestId } = render(<ActionButton {...defaultProps} icon="share" label="Share" />);

    expect(getByTestId('icon-share')).toBeTruthy();
  });

  it('paints the resting background until pressed, then the pressed one', () => {
    const { UNSAFE_root: root } = render(<ActionButton {...defaultProps} />);

    // The pressed flag lives inside Pressable, so call the style callback directly.
    const [pressable] = root.findAll((node) => typeof node.props.style === 'function');
    const style = pressable.props.style as (state: { pressed: boolean }) => unknown[];

    expect(style({ pressed: false })).toEqual([
      expect.objectContaining({ backgroundColor: 'grey5', borderRadius: 8 }),
      false,
    ]);
    expect(style({ pressed: true })).toEqual([
      expect.objectContaining({ backgroundColor: 'grey5' }),
      { backgroundColor: 'grey6' },
    ]);
  });

  it('styles the label with the theme text colour', () => {
    const { getByText } = render(<ActionButton {...defaultProps} />);

    expect(getByText('Copy')).toHaveStyle({ color: 'black', fontSize: 14 });
  });
});

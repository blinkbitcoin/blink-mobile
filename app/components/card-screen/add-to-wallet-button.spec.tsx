import { AddToWalletButton } from '@app/components/card-screen/add-to-wallet-button';
import { fonts } from '@app/rne-theme/fonts';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, StyleSheet, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        staticWhite: '#FFFFFF',
        staticDarkGrey: '#1d1d1d',
      },
    },
  }),
  makeStyles:
    (factory: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
      factory({ colors: { staticWhite: '#FFFFFF', staticDarkGrey: '#1d1d1d' } }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        AddToMobileWallet: {
          addTo: () => 'Add to',
        },
      },
    },
  }),
}));

let mockIsIos = false;
jest.mock('@app/utils/helper', () => ({
  get isIos() {
    return mockIsIos;
  },
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({
    name,
    color,
    width,
    height,
  }: {
    name: string;
    color: string;
    width: number;
    height: number;
  }) => (
    <View testID={`blink-icon-${name}`} accessibilityHint={`${color}-${width}-${height}`}>
      <RNText>{name}</RNText>
    </View>
  ),
}));

/** Records the props AddToWalletButton hands React Native's Pressable, which still renders. */
const mockPressableProps = jest.fn();
jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual(
    'react-native/Libraries/Components/Pressable/Pressable',
  ).default;
  const PressableMock = (props: Record<string, unknown>) => {
    mockPressableProps(props);
    return ReactActual.createElement(actual, props);
  };
  return { __esModule: true, default: PressableMock };
});

describe('AddToWalletButton', () => {
  const mockOnPress = jest.fn();

  const defaultProps = {
    onPress: mockOnPress,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsIos = false;
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<AddToWalletButton {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays add to text', async () => {
      const { getByText } = await render(<AddToWalletButton {...defaultProps} />);

      expect(getByText('Add to')).toBeTruthy();
    });

    it('renders google pay icon on android', async () => {
      mockIsIos = false;
      const { getByTestId } = await render(<AddToWalletButton {...defaultProps} />);

      expect(getByTestId('blink-icon-google-pay')).toBeTruthy();
    });

    it('renders apple pay icon on ios', async () => {
      mockIsIos = true;
      const { getByTestId } = await render(<AddToWalletButton {...defaultProps} />);

      expect(getByTestId('blink-icon-apple-pay')).toBeTruthy();
    });
  });

  describe('icon sizing', () => {
    it('uses correct dimensions for google pay icon', async () => {
      mockIsIos = false;
      const { getByTestId } = await render(<AddToWalletButton {...defaultProps} />);

      const icon = getByTestId('blink-icon-google-pay');
      expect(icon.props.accessibilityHint).toContain('62');
      expect(icon.props.accessibilityHint).toContain('24');
    });

    it('uses correct dimensions for apple pay icon', async () => {
      mockIsIos = true;
      const { getByTestId } = await render(<AddToWalletButton {...defaultProps} />);

      const icon = getByTestId('blink-icon-apple-pay');
      expect(icon.props.accessibilityHint).toContain('55');
      expect(icon.props.accessibilityHint).toContain('22');
    });
  });

  describe('interactions', () => {
    it('calls onPress when pressed', async () => {
      const { getByRole } = await render(<AddToWalletButton {...defaultProps} />);

      await fireEvent.press(getByRole('button'));

      expect(mockOnPress).toHaveBeenCalledTimes(1);
    });

    it('calls onPress multiple times when pressed multiple times', async () => {
      const { getByRole } = await render(<AddToWalletButton {...defaultProps} />);

      const button = getByRole('button');
      await fireEvent.press(button);
      await fireEvent.press(button);
      await fireEvent.press(button);

      expect(mockOnPress).toHaveBeenCalledTimes(3);
    });

    it('does not call onPress when disabled', async () => {
      const { getByRole } = await render(<AddToWalletButton {...defaultProps} disabled={true} />);

      await fireEvent.press(getByRole('button'));

      expect(mockOnPress).not.toHaveBeenCalled();
    });
  });

  describe('disabled state', () => {
    it('renders in disabled state', async () => {
      const { getByRole } = await render(<AddToWalletButton {...defaultProps} disabled={true} />);

      const button = getByRole('button');
      expect(button.props.accessibilityState.disabled).toBe(true);
    });

    it('renders in enabled state by default', async () => {
      const { getByRole } = await render(<AddToWalletButton {...defaultProps} />);

      const button = getByRole('button');
      expect(button.props.accessibilityState.disabled).toBe(false);
    });

    it('does not respond to press when disabled', async () => {
      const { getByRole } = await render(<AddToWalletButton {...defaultProps} disabled={true} />);

      const button = getByRole('button');
      await fireEvent.press(button);

      expect(mockOnPress).not.toHaveBeenCalled();
    });
  });

  describe('accessibility', () => {
    it('has button role', async () => {
      const { getByRole } = await render(<AddToWalletButton {...defaultProps} />);

      expect(getByRole('button')).toBeTruthy();
    });

    it('has correct accessibility label for android', async () => {
      mockIsIos = false;
      const { getByLabelText } = await render(<AddToWalletButton {...defaultProps} />);

      expect(getByLabelText('Add to Google Pay')).toBeTruthy();
    });

    it('has correct accessibility label for ios', async () => {
      mockIsIos = true;
      const { getByLabelText } = await render(<AddToWalletButton {...defaultProps} />);

      expect(getByLabelText('Add to Apple Wallet')).toBeTruthy();
    });
  });

  describe('callback references', () => {
    it('calls updated callback when reference changes', async () => {
      const firstOnPress = jest.fn();
      const secondOnPress = jest.fn();

      const { getByRole, rerender } = await render(<AddToWalletButton onPress={firstOnPress} />);

      await fireEvent.press(getByRole('button'));
      expect(firstOnPress).toHaveBeenCalledTimes(1);

      await rerender(<AddToWalletButton onPress={secondOnPress} />);

      await fireEvent.press(getByRole('button'));
      expect(secondOnPress).toHaveBeenCalledTimes(1);
      expect(firstOnPress).toHaveBeenCalledTimes(1);
    });
  });

  describe('rerender', () => {
    it('updates disabled state on rerender', async () => {
      const { getByRole, rerender } = await render(<AddToWalletButton {...defaultProps} />);

      expect(getByRole('button').props.accessibilityState.disabled).toBe(false);

      await rerender(<AddToWalletButton {...defaultProps} disabled={true} />);

      expect(getByRole('button').props.accessibilityState.disabled).toBe(true);
    });

    it('enables button on rerender', async () => {
      const { getByRole, rerender } = await render(
        <AddToWalletButton {...defaultProps} disabled={true} />,
      );

      expect(getByRole('button').props.accessibilityState.disabled).toBe(true);

      await rerender(<AddToWalletButton {...defaultProps} disabled={false} />);

      expect(getByRole('button').props.accessibilityState.disabled).toBe(false);
    });
  });

  describe('platform switching', () => {
    it('shows correct icon when platform changes', async () => {
      mockIsIos = false;
      const { getByTestId, queryByTestId, rerender } = await render(
        <AddToWalletButton {...defaultProps} />,
      );

      expect(getByTestId('blink-icon-google-pay')).toBeTruthy();
      expect(queryByTestId('blink-icon-apple-pay')).toBeNull();

      mockIsIos = true;
      await rerender(<AddToWalletButton {...defaultProps} />);

      expect(getByTestId('blink-icon-apple-pay')).toBeTruthy();
      expect(queryByTestId('blink-icon-google-pay')).toBeNull();
    });
  });

  describe('styles', () => {
    type StyleFn = (state: { pressed: boolean }) => object;

    const lastPressableProps = () => {
      const call = mockPressableProps.mock.lastCall;
      if (!call) throw new Error('Pressable was never rendered');
      return call[0];
    };

    // The style function the Pressable was last rendered with, called for the given state
    const styleFor = (pressed: boolean): Record<string, unknown> =>
      StyleSheet.flatten((lastPressableProps().style as StyleFn)({ pressed })) as Record<
        string,
        unknown
      >;

    it('uses the outlined white pill when idle', async () => {
      await render(<AddToWalletButton {...defaultProps} />);

      const style = styleFor(false);
      expect(style).toMatchObject({
        backgroundColor: '#FFFFFF',
        borderColor: '#1d1d1d',
        borderRadius: 100,
        height: 50,
      });
      expect(style.opacity).toBeUndefined();
      expect(style.transform).toBeUndefined();
    });

    it('dims and shrinks the button while pressed', async () => {
      await render(<AddToWalletButton {...defaultProps} />);

      expect(styleFor(true)).toMatchObject({
        opacity: 0.7,
        transform: [{ scale: 0.98 }],
      });
    });

    it('dims the button to half opacity when disabled', async () => {
      await render(<AddToWalletButton {...defaultProps} disabled={true} />);

      expect(styleFor(false).opacity).toBe(0.5);
    });

    it('draws the label and icon in dark grey', async () => {
      const { getByText, getByTestId } = await render(<AddToWalletButton {...defaultProps} />);

      expect(StyleSheet.flatten(getByText('Add to').props.style)).toMatchObject({
        color: '#1d1d1d',
        fontSize: 20,
        fontFamily: fonts.bold,
      });
      expect(getByTestId('blink-icon-google-pay').props.accessibilityHint).toBe('#1d1d1d-62-24');
    });
  });
});

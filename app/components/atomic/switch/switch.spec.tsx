import { Switch } from '@app/components/atomic/switch';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';

const mockWithTiming = jest.fn((value: number, _config?: { duration: number }) => value);
// Picks an end of the output range, so a style shows which colours it was given.
const mockInterpolateColor = jest.fn((progress: number, _input: number[], output: string[]) =>
  progress >= 1 ? output[1] : output[0],
);

jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: {
      View,
    },
    // Held in a ref so the value survives re-renders, as a shared value does.
    useSharedValue: (initial: number) =>
      jest.requireActual<typeof import('react')>('react').useRef({ value: initial }).current,
    useAnimatedStyle: (updater: () => object) => updater(),
    withTiming: (value: number, config: { duration: number }) => mockWithTiming(value, config),
    interpolateColor: (progress: number, input: number[], output: string[]) =>
      mockInterpolateColor(progress, input, output),
  };
});

const renderWithTheme = async (component: React.ReactElement) => {
  return render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">{component}</TypesafeI18n>
    </ThemeProvider>,
  );
};

const withProviders = (component: React.ReactElement) => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">{component}</TypesafeI18n>
  </ThemeProvider>
);

const viewStyleWithWidth = (width: number) => {
  const [view] = screen.container.queryAll(
    (node) => node.type === 'View' && StyleSheet.flatten(node.props.style)?.width === width,
  );
  return StyleSheet.flatten(view?.props.style) as ViewStyle;
};

const trackStyle = () => viewStyleWithWidth(51);
const thumbStyle = () => viewStyleWithWidth(27);

/** The host view does not carry onPress, so the real Pressable is wrapped to record it. The
 *  registry instance is the one the component reads Pressable from (a namespace import would
 *  be an interop copy the spy cannot reach). */
const pressHandlers: (() => void)[] = [];
const reactNative = jest.requireActual<typeof import('react-native')>('react-native');
const RealPressable = reactNative.Pressable;
const RecordingPressable = ({ ref, ...props }: React.ComponentProps<typeof RealPressable>) => {
  if (typeof props.onPress === 'function') {
    pressHandlers.push(props.onPress as () => void);
  }
  return <RealPressable ref={ref} {...props} />;
};

loadLocale('en');

describe('Switch', () => {
  const mockOnValueChange = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} />,
      );

      expect(toJSON()).toBeTruthy();
    });

    it('renders with value true', async () => {
      const { toJSON } = await renderWithTheme(
        <Switch value={true} onValueChange={mockOnValueChange} />,
      );

      expect(toJSON()).toBeTruthy();
    });

    it('renders with value false', async () => {
      const { toJSON } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} />,
      );

      expect(toJSON()).toBeTruthy();
    });

    it('renders in disabled state', async () => {
      const { toJSON } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} disabled />,
      );

      expect(toJSON()).toBeTruthy();
    });
  });

  describe('interactions', () => {
    it('calls onValueChange with true when pressed while value is false', async () => {
      const { getByTestId } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      );

      const pressable = getByTestId('switch');
      await fireEvent(pressable, 'press');

      expect(mockOnValueChange).toHaveBeenCalledWith(true);
      expect(mockOnValueChange).toHaveBeenCalledTimes(1);
    });

    it('calls onValueChange with false when pressed while value is true', async () => {
      const { getByTestId } = await renderWithTheme(
        <Switch value={true} onValueChange={mockOnValueChange} testID="switch" />,
      );

      const pressable = getByTestId('switch');
      await fireEvent(pressable, 'press');

      expect(mockOnValueChange).toHaveBeenCalledWith(false);
      expect(mockOnValueChange).toHaveBeenCalledTimes(1);
    });

    /** A touch dragged away to cancel only starts a press. */
    it('changes nothing on a touch that never completes a press', async () => {
      const { getByTestId } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      );

      const pressable = getByTestId('switch');
      await fireEvent(pressable, 'pressIn');
      await fireEvent(pressable, 'pressOut');

      expect(mockOnValueChange).not.toHaveBeenCalled();
    });

    it('does not call onValueChange when disabled and pressed', async () => {
      const { getByTestId } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} disabled testID="switch" />,
      );

      const pressable = getByTestId('switch');
      await fireEvent(pressable, 'press');

      expect(mockOnValueChange).not.toHaveBeenCalled();
    });

    it('toggles correctly on multiple presses', async () => {
      const { getByTestId, rerender } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      );

      const pressable = getByTestId('switch');

      await fireEvent(pressable, 'press');
      expect(mockOnValueChange).toHaveBeenCalledWith(true);

      await rerender(
        <ThemeProvider theme={theme}>
          <TypesafeI18n locale="en">
            <Switch value={true} onValueChange={mockOnValueChange} testID="switch" />
          </TypesafeI18n>
        </ThemeProvider>,
      );

      await fireEvent(pressable, 'press');
      expect(mockOnValueChange).toHaveBeenCalledWith(false);

      expect(mockOnValueChange).toHaveBeenCalledTimes(2);
    });
  });

  describe('disabled state', () => {
    it('does not respond to press when disabled is true', async () => {
      const { getByTestId } = await renderWithTheme(
        <Switch value={true} onValueChange={mockOnValueChange} disabled={true} testID="switch" />,
      );

      const pressable = getByTestId('switch');
      await fireEvent(pressable, 'press');

      expect(mockOnValueChange).not.toHaveBeenCalled();
    });

    it('responds to press when disabled is false', async () => {
      const { getByTestId } = await renderWithTheme(
        <Switch value={true} onValueChange={mockOnValueChange} disabled={false} testID="switch" />,
      );

      const pressable = getByTestId('switch');
      await fireEvent(pressable, 'press');

      expect(mockOnValueChange).toHaveBeenCalledWith(false);
    });

    it('responds to press when disabled is not provided (default false)', async () => {
      const { getByTestId } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      );

      const pressable = getByTestId('switch');
      await fireEvent(pressable, 'press');

      expect(mockOnValueChange).toHaveBeenCalledWith(true);
    });
  });

  describe('callback behavior', () => {
    it('always inverts the current value on press', async () => {
      const { getByTestId, rerender } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      );

      const pressable = getByTestId('switch');

      await fireEvent(pressable, 'press');
      expect(mockOnValueChange).toHaveBeenLastCalledWith(true);

      await rerender(
        <ThemeProvider theme={theme}>
          <TypesafeI18n locale="en">
            <Switch value={true} onValueChange={mockOnValueChange} testID="switch" />
          </TypesafeI18n>
        </ThemeProvider>,
      );
      await fireEvent(pressable, 'press');
      expect(mockOnValueChange).toHaveBeenLastCalledWith(false);

      await rerender(
        <ThemeProvider theme={theme}>
          <TypesafeI18n locale="en">
            <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />
          </TypesafeI18n>
        </ThemeProvider>,
      );
      await fireEvent(pressable, 'press');
      expect(mockOnValueChange).toHaveBeenLastCalledWith(true);
    });

    it('calls the correct callback when callback reference changes', async () => {
      const firstCallback = jest.fn();
      const secondCallback = jest.fn();

      const { getByTestId, rerender } = await renderWithTheme(
        <Switch value={false} onValueChange={firstCallback} testID="switch" />,
      );

      const pressable = getByTestId('switch');

      await fireEvent(pressable, 'press');
      expect(firstCallback).toHaveBeenCalledWith(true);
      expect(secondCallback).not.toHaveBeenCalled();

      await rerender(
        <ThemeProvider theme={theme}>
          <TypesafeI18n locale="en">
            <Switch value={false} onValueChange={secondCallback} testID="switch" />
          </TypesafeI18n>
        </ThemeProvider>,
      );

      await fireEvent(pressable, 'press');
      expect(secondCallback).toHaveBeenCalledWith(true);
      expect(firstCallback).toHaveBeenCalledTimes(1);
    });
  });

  describe('accessibility', () => {
    it('is announced as a switch with the default label and its state', async () => {
      await renderWithTheme(<Switch value={true} onValueChange={mockOnValueChange} />);

      const toggle = screen.getByRole('switch');
      expect(toggle.props.accessibilityLabel).toBe('Switch');
      expect(toggle.props.accessibilityState).toEqual({ checked: true, disabled: false });
    });

    it("uses the caller's label and reports being disabled", async () => {
      await renderWithTheme(
        <Switch
          value={false}
          onValueChange={mockOnValueChange}
          disabled
          accessibilityLabel="Hide balance"
        />,
      );

      const toggle = screen.getByLabelText('Hide balance');
      expect(toggle.props.accessibilityState).toEqual({ checked: false, disabled: true });
    });

    it("applies the caller's style to the pressable", async () => {
      const callerStyle = { marginLeft: 12 };
      await renderWithTheme(
        <Switch
          value={false}
          onValueChange={mockOnValueChange}
          style={callerStyle}
          testID="switch"
        />,
      );

      expect(StyleSheet.flatten(screen.getByTestId('switch').props.style)).toMatchObject({
        marginLeft: 12,
      });
    });
  });

  describe('appearance', () => {
    it('draws an off switch with a grey track and the thumb at the start', async () => {
      await renderWithTheme(<Switch value={false} onValueChange={mockOnValueChange} />);

      expect(trackStyle()).toMatchObject({
        height: 31,
        borderRadius: 15.5,
        paddingHorizontal: 2,
        backgroundColor: light.neutral,
      });
      expect(trackStyle().opacity).toBeUndefined();
      expect(thumbStyle()).toMatchObject({
        height: 27,
        borderRadius: 13.5,
        backgroundColor: light.staticWhite,
        shadowColor: light.staticBlack,
        transform: [{ translateX: 0 }],
      });
      expect(mockInterpolateColor).toHaveBeenCalledWith(0, [0, 1], [light.neutral, light.accent]);
    });

    it('draws an on switch with a primary track and the thumb moved across', async () => {
      await renderWithTheme(<Switch value={true} onValueChange={mockOnValueChange} />);

      expect(trackStyle().backgroundColor).toBe(light.accent);
      // 51 track - 27 thumb - 2 * 2 offset
      expect(thumbStyle().transform).toEqual([{ translateX: 20 }]);
    });

    it("halves the track's opacity when disabled", async () => {
      await renderWithTheme(<Switch value={false} onValueChange={mockOnValueChange} disabled />);

      expect(trackStyle().opacity).toBe(0.5);
    });
  });

  describe('animation', () => {
    it('animates to its initial value on mount', async () => {
      await renderWithTheme(<Switch value={true} onValueChange={mockOnValueChange} />);

      expect(mockWithTiming).toHaveBeenCalledTimes(1);
      expect(mockWithTiming).toHaveBeenCalledWith(1, { duration: 150 });
    });

    it('animates on press and skips the animation when the parent echoes the new value', async () => {
      const { rerender } = await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} testID="switch" />,
      );
      mockWithTiming.mockClear();

      await fireEvent(screen.getByTestId('switch'), 'press');
      expect(mockWithTiming).toHaveBeenCalledTimes(1);
      expect(mockWithTiming).toHaveBeenCalledWith(1, { duration: 150 });

      await rerender(
        withProviders(<Switch value={true} onValueChange={mockOnValueChange} testID="switch" />),
      );
      expect(mockWithTiming).toHaveBeenCalledTimes(1);
      expect(thumbStyle().transform).toEqual([{ translateX: 20 }]);
    });

    it('animates when the value changes from outside', async () => {
      const { rerender } = await renderWithTheme(
        <Switch value={true} onValueChange={mockOnValueChange} />,
      );
      mockWithTiming.mockClear();

      await rerender(withProviders(<Switch value={false} onValueChange={mockOnValueChange} />));

      expect(mockWithTiming).toHaveBeenCalledTimes(1);
      expect(mockWithTiming).toHaveBeenCalledWith(0, { duration: 150 });
    });

    it('does not animate a press while disabled', async () => {
      await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} disabled testID="switch" />,
      );
      mockWithTiming.mockClear();

      await fireEvent(screen.getByTestId('switch'), 'press');

      expect(mockWithTiming).not.toHaveBeenCalled();
    });

    it('ignores a press handler call while disabled', async () => {
      pressHandlers.length = 0;
      const pressableSpy = jest
        .spyOn(reactNative as unknown as { Pressable: unknown }, 'Pressable', 'get')
        .mockReturnValue(RecordingPressable);

      await renderWithTheme(
        <Switch value={false} onValueChange={mockOnValueChange} disabled testID="switch" />,
      );
      pressableSpy.mockRestore();
      mockWithTiming.mockClear();

      // A disabled Pressable never fires onPress, so the guard is reached directly.
      const press = pressHandlers[pressHandlers.length - 1];
      expect(press).toBeDefined();
      press();

      expect(mockWithTiming).not.toHaveBeenCalled();
      expect(mockOnValueChange).not.toHaveBeenCalled();
    });
  });
});

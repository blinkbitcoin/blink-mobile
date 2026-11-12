import BlinkSliderButton from '@app/components/atomic/blink-slider-button/blink-slider-button';
import theme from '@app/rne-theme/theme';
import { type Colors, ThemeProvider, useTheme } from '@rn-vui/themed';
import { act, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { useEffect } from 'react';
import { Dimensions, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';

type PanConfig = {
  enabled: boolean;
  onUpdate: (event: { translationX: number }) => void;
  onDeactivate: () => void;
};

let mockPanConfig: PanConfig | undefined;
const mockWithSpring = jest.fn((value: number) => value);

jest.mock('react-native-gesture-handler', () => ({
  usePanGesture: (config: PanConfig) => {
    mockPanConfig = config;
    return config;
  },
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}));

// Shared values live in a ref and animated styles are computed on every render, so a
// re-render after a gesture shows where the handle and label have moved to.
jest.mock('react-native-reanimated', () => {
  const { useRef } = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const interpolate = (value: number, input: number[], output: number[]) => {
    const ratio = (value - input[0]) / (input[1] - input[0]);
    const clamped = Math.min(1, Math.max(0, ratio));
    return output[0] + clamped * (output[1] - output[0]);
  };
  const fade = { duration: (ms: number) => ({ fadeMs: ms }) };
  return {
    __esModule: true,
    default: { View: RN.View, Text: RN.Text },
    Extrapolate: { CLAMP: 'clamp' },
    Extrapolation: { CLAMP: 'clamp' },
    FadeIn: fade,
    FadeOut: fade,
    interpolate,
    runOnJS: (fn: () => void) => fn,
    useAnimatedStyle: (updater: () => object) => updater(),
    useSharedValue: (initial: number) => useRef({ value: initial }).current,
    withSpring: (value: number) => mockWithSpring(value),
  };
});

// Stands in for the handle's icon with a host element carrying the props the
// slider handed it.
jest.mock('@app/components/atomic/blink-icon', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIcon: (props: Record<string, unknown>) => <View testID="blink-icon" {...props} />,
  };
});

// Host instances of the given type, in render order.
const hostElements = (type: string) => screen.container.queryAll((node) => node.type === type);

let themeColors: Colors;
const CaptureColors = () => {
  const { colors } = useTheme().theme;
  useEffect(() => {
    themeColors = colors;
  }, [colors]);
  return null;
};

type Props = React.ComponentProps<typeof BlinkSliderButton>;

const element = (props: Partial<Props> = {}) => (
  <ThemeProvider theme={theme}>
    <CaptureColors />
    <BlinkSliderButton
      onSwipe={jest.fn()}
      initialText="Slide to send"
      loadingText="Sending"
      {...props}
    />
  </ThemeProvider>
);

const renderSlider = async (props: Partial<Props> = {}) => render(element(props));

const pan = () => {
  if (!mockPanConfig) throw new Error('usePanGesture was not called');
  return mockPanConfig;
};

const flat = <T,>(style: unknown) => StyleSheet.flatten(style as never) as T;

const handleStyle = () => flat<ViewStyle>(screen.getByTestId('slider').props.style);
const labelStyle = () => flat<TextStyle>(screen.getByText('Slide to send').props.style);
const translateXOf = (style: ViewStyle | TextStyle) =>
  (style.transform as { translateX: number }[])[0].translateX;

// The screen less 40 of padding, and the travel stops 50 short of its end.
const buttonWidth = Dimensions.get('window').width - 40;
const swipeRange = buttonWidth - 50;

describe('BlinkSliderButton', () => {
  beforeEach(() => {
    mockPanConfig = undefined;
    mockWithSpring.mockClear();
  });

  it('draws a track as wide as the screen less its padding, with the label and handle', async () => {
    await renderSlider();

    const track = hostElements('View')[0];
    expect(flat<ViewStyle>(track.props.style)).toMatchObject({
      width: buttonWidth,
      height: 60,
      backgroundColor: themeColors.surfaceInteractive,
      borderColor: themeColors.neutral,
    });
    expect(screen.getByText('Slide to send')).toBeTruthy();
    expect(labelStyle()).toMatchObject({ color: themeColors.textMuted, opacity: 1 });
    expect(translateXOf(labelStyle())).toBe(0);
    expect(screen.queryByText('Sending')).toBeNull();
    expect(hostElements('ActivityIndicator')).toHaveLength(0);
  });

  it('draws the handle in the primary colour with a right arrow, at the start', async () => {
    await renderSlider();

    expect(handleStyle()).toMatchObject({
      backgroundColor: themeColors.accent,
      width: 60,
      height: 60,
    });
    expect(translateXOf(handleStyle())).toBe(0);
    expect(screen.getByTestId('slider').props.accessibilityLabel).toBeUndefined();
    expect(screen.getByTestId('slider').props.exiting).toEqual({ fadeMs: 400 });
    expect(screen.getByTestId('blink-icon').props).toMatchObject({
      name: 'arrow-right',
      size: 30,
      color: 'white',
    });
  });

  it('springs the handle back to the start on mount', async () => {
    await renderSlider();

    expect(mockWithSpring).toHaveBeenCalledWith(0);
  });

  it('enables the pan gesture when neither loading nor disabled', async () => {
    await renderSlider();

    expect(pan().enabled).toBe(true);
  });

  it('moves the handle and slides and fades the label as it is dragged', async () => {
    const { rerender } = await renderSlider();

    await act(() => pan().onUpdate({ translationX: 100 }));
    await rerender(element());

    expect(translateXOf(handleStyle())).toBeCloseTo((80 / (buttonWidth - 20)) * buttonWidth);
    expect(translateXOf(labelStyle())).toBeCloseTo((80 / (swipeRange - 20)) * (buttonWidth / 3));
    expect(labelStyle().opacity).toBeCloseTo(1 - 100 / (buttonWidth / 4));
  });

  it("follows the drag's distance whichever way it goes", async () => {
    const { rerender } = await renderSlider();

    await act(() => pan().onUpdate({ translationX: -100 }));
    await rerender(element());

    expect(translateXOf(handleStyle())).toBeCloseTo((80 / (buttonWidth - 20)) * buttonWidth);
  });

  it('keeps the handle where it was when dragged past the end of its travel', async () => {
    const { rerender } = await renderSlider();

    await act(() => pan().onUpdate({ translationX: swipeRange }));
    await act(() => pan().onUpdate({ translationX: swipeRange + 1 }));
    await rerender(element());

    expect(translateXOf(handleStyle())).toBeCloseTo(
      ((swipeRange - 20) / (buttonWidth - 20)) * buttonWidth,
    );
    expect(labelStyle().opacity).toBe(0);
    expect(translateXOf(labelStyle())).toBeCloseTo(buttonWidth / 3);
  });

  it('springs back without swiping when let go short of 60% of the travel', async () => {
    const onSwipe = jest.fn();
    const { rerender } = await renderSlider({ onSwipe });
    mockWithSpring.mockClear();

    await act(() => pan().onUpdate({ translationX: swipeRange * 0.6 - 1 }));
    await act(() => pan().onDeactivate());
    await rerender(element({ onSwipe }));

    expect(onSwipe).not.toHaveBeenCalled();
    expect(mockWithSpring).toHaveBeenCalledWith(0);
    expect(translateXOf(handleStyle())).toBe(0);
  });

  it('swipes when let go at 60% of the travel or more', async () => {
    const onSwipe = jest.fn();
    await renderSlider({ onSwipe });
    mockWithSpring.mockClear();

    await act(() => pan().onUpdate({ translationX: swipeRange * 0.6 }));
    await act(() => pan().onDeactivate());

    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(mockWithSpring).not.toHaveBeenCalled();
  });

  it('greys out the handle, hides the label and disables the gesture when disabled', async () => {
    await renderSlider({ disabled: true });

    expect(handleStyle().backgroundColor).toBe(themeColors.disabled);
    expect(themeColors.disabled).toEqual(expect.any(String));
    expect(screen.queryByText('Slide to send')).toBeNull();
    expect(pan().enabled).toBe(false);
  });

  it('swaps the handle for the loading text and a spinner while loading', async () => {
    await renderSlider({ isLoading: true });

    expect(screen.queryByTestId('slider')).toBeNull();
    expect(screen.getByText('Sending')).toBeTruthy();
    expect(flat<TextStyle>(screen.getByText('Sending').props.style).color).toBe(
      themeColors.textMuted,
    );
    expect(hostElements('ActivityIndicator')[0].props).toMatchObject({
      size: 'small',
      color: themeColors.accent,
    });
    // The label stays behind the loading text unless the slider is disabled.
    expect(screen.getByText('Slide to send')).toBeTruthy();
    expect(pan().enabled).toBe(false);
  });

  it('does not spring back while loading, and springs back once loading ends', async () => {
    const { rerender } = await renderSlider();
    await act(() => pan().onUpdate({ translationX: swipeRange }));
    mockWithSpring.mockClear();

    await rerender(element({ isLoading: true }));
    expect(mockWithSpring).not.toHaveBeenCalled();

    await rerender(element({ isLoading: false }));
    expect(mockWithSpring).toHaveBeenCalledWith(0);
    // The reset happens in an effect, after that render, so the next one shows it.
    await rerender(element({ isLoading: false }));
    expect(translateXOf(handleStyle())).toBe(0);
  });

  it('renders its loading row as a plain Text label beside the spinner', async () => {
    await renderSlider({ isLoading: true, disabled: true });

    expect(screen.queryByText('Slide to send')).toBeNull();
    expect(hostElements('Text').map((node) => node.props.children)).toContain('Sending');
  });
});

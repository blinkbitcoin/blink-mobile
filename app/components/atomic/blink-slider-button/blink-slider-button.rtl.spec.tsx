import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Dimensions, I18nManager, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';

type PanConfig = {
  onUpdate: (event: { translationX: number }) => void;
};

let mockPanConfig: PanConfig | undefined;

jest.mock('react-native-gesture-handler', () => ({
  usePanGesture: (config: PanConfig) => {
    mockPanConfig = config;
    return config;
  },
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}));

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
    withSpring: (value: number) => value,
  };
});

// The component reads isRTL once, when its module loads, so it is loaded only after
// the layout direction has been switched.
I18nManager.isRTL = true;
const BlinkSliderButton = (
  jest.requireActual(
    '@app/components/atomic/blink-slider-button/blink-slider-button',
  ) as typeof import('@app/components/atomic/blink-slider-button/blink-slider-button')
).default;

const element = () => (
  <ThemeProvider theme={theme}>
    <BlinkSliderButton onSwipe={jest.fn()} initialText="Slide to send" loadingText="Sending" />
  </ThemeProvider>
);

const translateXOf = (style: unknown) =>
  (
    (StyleSheet.flatten(style as never) as ViewStyle | TextStyle).transform as {
      translateX: number;
    }[]
  )[0].translateX;

describe('BlinkSliderButton in a right-to-left layout', () => {
  it("points the handle's arrow left", async () => {
    await render(element());

    expect(screen.getByTestId('icon-arrow-left')).toBeTruthy();
    expect(screen.queryByTestId('icon-arrow-right')).toBeNull();
  });

  it('moves the handle and the label leftwards as it is dragged', async () => {
    const { rerender } = await render(element());

    await act(() => mockPanConfig?.onUpdate({ translationX: -100 }));
    await rerender(element());

    const buttonWidth = Dimensions.get('window').width - 40;
    const swipeRange = buttonWidth - 50;
    expect(translateXOf(screen.getByTestId('slider').props.style)).toBeCloseTo(
      -(80 / (buttonWidth - 20)) * buttonWidth,
    );
    expect(translateXOf(screen.getByText('Slide to send').props.style)).toBeCloseTo(
      -(80 / (swipeRange - 20)) * (buttonWidth / 3),
    );
  });
});

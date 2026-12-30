import { SuccessGlow } from '@app/components/success-glow';
import { dark, light } from '@app/rne-theme/colors';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { getAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

const FRAME = { centerX: 180, centerY: 400, radius: 800 };

const Glow = ({ progress }: { progress: number }) => {
  const shared = useSharedValue(progress);
  return <SuccessGlow progress={shared} {...FRAME} />;
};

const renderGlow = (progress: number, mode: 'light' | 'dark' = 'light') =>
  render(
    <ThemeProvider theme={createTheme({ lightColors: light, darkColors: dark, mode })}>
      <Glow progress={progress} />
    </ThemeProvider>,
  );

/** The one view the gradient is drawn on. */
const bloom = (): ReactTestInstance =>
  screen.container.queryAll(
    (node) => StyleSheet.flatten(node.props.style)?.experimental_backgroundImage !== undefined,
  )[0];

// reanimated types getAnimatedStyle as taking no arguments, though it reads the
// animated style off the rendered node it is given
const readAnimatedStyle = getAnimatedStyle as unknown as (node: unknown) => object;

const gradient = () =>
  StyleSheet.flatten(bloom().props.style).experimental_backgroundImage as string;

describe('SuccessGlow', () => {
  it('draws a circle of the full radius around the centre it is given', async () => {
    await renderGlow(1);

    expect(StyleSheet.flatten(bloom().props.style)).toMatchObject({
      position: 'absolute',
      left: FRAME.centerX - FRAME.radius,
      top: FRAME.centerY - FRAME.radius,
      width: FRAME.radius * 2,
      height: FRAME.radius * 2,
      borderRadius: FRAME.radius,
    });
  });

  /** Grown by scale alone, so it starts at the centre and a re-render can't move it. */
  it('grows by scale from a speck to full size', async () => {
    await renderGlow(0);
    expect(readAnimatedStyle(bloom())).toMatchObject({ transform: [{ scale: 0.001 }] });
    await screen.unmount();

    await renderGlow(1);
    expect(readAnimatedStyle(bloom())).toMatchObject({ transform: [{ scale: 1 }] });
  });

  it('takes no touches, so the actions over it stay pressable', async () => {
    await renderGlow(1);

    let wrapper = bloom().parent;
    while (wrapper && wrapper.props.pointerEvents === undefined) wrapper = wrapper.parent;

    expect(wrapper?.props.pointerEvents).toBe('none');
  });

  /** Theme tokens both ways, so it lifts off black and sinks into white. */
  it.each([
    ['light', light],
    ['dark', dark],
  ] as const)('runs from the ground to the pressed surface in %s mode', async (mode, colors) => {
    await renderGlow(1, mode);

    expect(gradient()).toBe(
      `radial-gradient(circle farthest-corner, ${colors.backgroundDefault} 0%, ` +
        `${colors.backgroundDefault} 19.80%, ${colors.surfacePressed} 70.71%, ` +
        `transparent 70.71%)`,
    );
  });
});

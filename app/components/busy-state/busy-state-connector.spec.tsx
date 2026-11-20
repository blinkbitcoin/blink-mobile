import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';

// The worklet hooks only compute here: a style is the worklet's value at render.
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<object>('react-native-reanimated'),
  __esModule: true,
  useAnimatedStyle: (worklet: () => object) => worklet(),
}));

// The dash line as a host element carrying what the connector handed it.
jest.mock('react-native-svg', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: ({ children }: { children?: React.ReactNode }) => children ?? null,
    Line: (props: Record<string, unknown>) => <View testID="dash-line" {...props} />,
  };
});

// eslint-disable-next-line import/first
import { BusyStateConnector } from '@app/components/busy-state/busy-state-connector';
// eslint-disable-next-line import/first
import {
  CHIP_SIZE,
  CONNECTOR_LENGTH,
  DASH_OFF,
  DASH_ON,
  DASH_PERIOD,
  Z_CONNECTOR,
} from '@app/components/busy-state/config';

const renderConnector = (progress: number, march: number) =>
  render(
    <ThemeProvider theme={theme}>
      <BusyStateConnector
        progress={{ value: progress } as never}
        march={{ value: march } as never}
      />
    </ThemeProvider>,
  );

/** The clipping window, then the marching strip inside it. */
const layers = () => {
  const [window, strip] = screen.container
    .queryAll((node) => node.type === 'View' && node.props.testID !== 'dash-line')
    .map((node) => StyleSheet.flatten(node.props.style) as ViewStyle);
  const translateX = (strip.transform as { translateX: number }[])[0].translateX;
  return { window, strip, translateX };
};

describe('BusyStateConnector', () => {
  it('has no gap while the chips are stacked', async () => {
    await renderConnector(0, 0);

    const { window, translateX } = layers();
    expect(window).toMatchObject({
      left: CHIP_SIZE + CONNECTOR_LENGTH / 2,
      width: 0,
      overflow: 'hidden',
      zIndex: Z_CONNECTOR,
    });
    expect(translateX).toBe(-CONNECTOR_LENGTH / 2);
  });

  it('opens the window about its centre as the chips spread', async () => {
    await renderConnector(0.5, 0);

    const { window } = layers();
    expect(window).toMatchObject({
      left: CHIP_SIZE + CONNECTOR_LENGTH / 4,
      width: CONNECTOR_LENGTH / 2,
    });
  });

  it('fills the gap between the chips once spread, the strip marching with the dashes', async () => {
    await renderConnector(1, 3);

    const { window, strip, translateX } = layers();
    expect(window).toMatchObject({ left: CHIP_SIZE, width: CONNECTOR_LENGTH });
    expect(strip).toMatchObject({ left: -DASH_PERIOD, width: CONNECTOR_LENGTH + DASH_PERIOD });
    expect(translateX).toBe(3);
  });

  it('draws the dashes in the muted text colour, 4 on and 4 off', async () => {
    await renderConnector(1, 0);

    expect(screen.getByTestId('dash-line').props).toMatchObject({
      x1: 0,
      x2: CONNECTOR_LENGTH + DASH_PERIOD,
      stroke: light.textMuted,
      strokeWidth: 1,
      strokeDasharray: [DASH_ON, DASH_OFF],
      strokeLinecap: 'butt',
    });
  });
});

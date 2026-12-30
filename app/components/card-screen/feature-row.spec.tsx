import { FeatureRow } from '@app/components/card-screen/feature-row';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';

const mockIconProps = jest.fn();

jest.mock('@app/components/atomic/blink-icon', () => {
  const actual = jest.requireActual('@app/components/atomic/blink-icon');
  const { Text } = jest.requireActual('react-native');
  return {
    ...actual,
    BlinkIcon: (props: { name: string }) => {
      mockIconProps(props);
      return <Text testID={`icon-${props.name}`}>{props.name}</Text>;
    },
  };
});

const renderRow = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

describe('FeatureRow', () => {
  beforeEach(() => {
    mockIconProps.mockClear();
  });

  it('shows the icon and the title', async () => {
    const { getByTestId, getByText } = await renderRow(
      <FeatureRow icon="card" title="Blink Card" />,
    );

    expect(getByTestId('icon-card')).toBeTruthy();
    expect(getByText('Blink Card')).toBeTruthy();
  });

  it("draws the icon in the design's circle", async () => {
    await renderRow(<FeatureRow icon="headset" title="Personal account manager" />);

    expect(mockIconProps).toHaveBeenCalledWith(
      expect.objectContaining({ size: 16, containerSize: 26 }),
    );
  });

  it('draws the icon in the foreground colour on a neutral circle', async () => {
    await renderRow(<FeatureRow icon="headset" title="Personal account manager" />);

    expect(mockIconProps).toHaveBeenCalledWith(
      expect.objectContaining({
        color: theme.lightColors?.textOnBackground,
        backgroundColor: theme.lightColors?.neutral,
      }),
    );
  });

  it('shows the subtitle under the title when given', async () => {
    const { getByText } = await renderRow(
      <FeatureRow icon="card" title="Blink Card" subtitle="your Visa card, ready today" />,
    );

    expect(getByText('your Visa card, ready today')).toBeTruthy();
  });

  it('shows the badge when given', async () => {
    const { getByText } = await renderRow(
      <FeatureRow icon="bitcoin" title="On/Off ramping" badge="in 12 months" />,
    );

    expect(getByText('in 12 months')).toBeTruthy();
  });

  /** An empty string would otherwise reach the tree as bare text outside a `Text`. */
  it('renders nothing extra for an empty subtitle or badge', async () => {
    const { toJSON } = await renderRow(
      <FeatureRow icon="bitcoin" title="On/Off ramping" subtitle="" badge="" />,
    );
    const { toJSON: plain } = await renderRow(<FeatureRow icon="bitcoin" title="On/Off ramping" />);

    expect(toJSON()).toEqual(plain());
  });
});

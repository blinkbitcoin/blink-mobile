import PhoneInputSkeleton from '@app/components/phone-input/phone-input-skeleton';
import { createTheme, ThemeProvider, useTheme } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { View } from 'react-native';

/** The loader draws with SVG; stand-ins expose the props it was handed as plain views. */
jest.mock('react-content-loader/native', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { View: RNView } = jest.requireActual('react-native');
  const ContentLoader = ({
    children,
    ...props
  }: React.PropsWithChildren<Record<string, unknown>>) =>
    ReactActual.createElement(RNView, { testID: 'content-loader', loader: props }, children);
  const Rect = (props: Record<string, unknown>) =>
    ReactActual.createElement(RNView, { testID: 'content-loader-rect', rect: props });
  return { __esModule: true, default: ContentLoader, Rect };
});

type LoaderColors = { loaderBackground: string; loaderForeground: string };
const ThemeProbe: React.FC<{ onColors: (colors: LoaderColors) => void }> = ({ onColors }) => {
  onColors(useTheme().theme.colors);
  return null;
};

// Distinct literal colours, so swapping or dropping them cannot go unnoticed.
const theme = createTheme({
  lightColors: { loaderBackground: '#bg1', loaderForeground: '#fg1' },
});

const renderSkeleton = async (node: React.ReactElement) => {
  let themeColors: LoaderColors | undefined;
  const utils = await render(
    <ThemeProvider theme={theme}>
      <View>
        <ThemeProbe
          onColors={(colors) => {
            themeColors = colors;
          }}
        />
        {node}
      </View>
    </ThemeProvider>,
  );
  return { ...utils, getThemeColors: () => themeColors };
};

describe('PhoneInputSkeleton', () => {
  it('draws a 60-high full-width bar at the default speed', async () => {
    const { getByTestId } = await renderSkeleton(<PhoneInputSkeleton />);

    expect(getByTestId('content-loader').props.loader).toEqual(
      expect.objectContaining({ height: 60, width: '100%', speed: 0.6 }),
    );
    expect(getByTestId('content-loader-rect').props.rect).toEqual({
      x: '0',
      y: '0',
      rx: '8',
      ry: '8',
      width: '100%',
      height: 60,
    });
  });

  it('follows the height and speed it is given, for both the loader and the bar', async () => {
    const { getByTestId } = await renderSkeleton(<PhoneInputSkeleton height={42} speed={1.5} />);

    expect(getByTestId('content-loader').props.loader).toEqual(
      expect.objectContaining({ height: 42, speed: 1.5 }),
    );
    expect(getByTestId('content-loader-rect').props.rect.height).toBe(42);
  });

  it("paints with the theme's loader colours", async () => {
    const { getByTestId, getThemeColors } = await renderSkeleton(<PhoneInputSkeleton />);
    const themeColors = getThemeColors();
    if (!themeColors) throw new Error('theme probe did not render');

    expect(themeColors.loaderBackground).toBe('#bg1');
    expect(themeColors.loaderForeground).toBe('#fg1');
    expect(getByTestId('content-loader').props.loader).toEqual(
      expect.objectContaining({ backgroundColor: '#bg1', foregroundColor: '#fg1' }),
    );
  });
});

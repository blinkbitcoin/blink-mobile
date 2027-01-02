import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import TransactionHistorySkeleton from '@app/screens/transaction-history/transaction-history-skeleton';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';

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

const renderSkeleton = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TransactionHistorySkeleton />
    </ThemeProvider>,
  );

describe('TransactionHistorySkeleton', () => {
  it("fills the window height, full width, at speed 1.2 with the theme's loader colours", async () => {
    const { height } = jest.requireActual('react-native').Dimensions.get('window');
    const { getByTestId } = await renderSkeleton();

    expect(getByTestId('content-loader').props.loader).toEqual({
      height,
      width: '100%',
      speed: 1.2,
      backgroundColor: light.loaderBackground,
      foregroundColor: light.loaderForeground,
    });
  });

  it('draws six 60-high rounded rows stacked 62 apart from y=40', async () => {
    const { getAllByTestId } = await renderSkeleton();

    const rects = getAllByTestId('content-loader-rect').map((node) => node.props.rect);
    expect(rects).toEqual(
      ['40', '102', '164', '226', '288', '350'].map((y) => ({
        x: '0',
        y,
        rx: '10',
        ry: '10',
        width: '100%',
        height: '60',
      })),
    );
  });

  it('stretches its container to fill the space it is given', async () => {
    const { toJSON } = await renderSkeleton();

    const tree = toJSON();
    expect(!Array.isArray(tree) && tree?.props.style).toEqual({
      flex: 1,
      alignSelf: 'stretch',
    });
  });
});

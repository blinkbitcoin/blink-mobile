import { PaginationItem } from '@app/components/pagination/pagination-item';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { getAnimatedStyle, makeMutable } from 'react-native-reanimated';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

const renderItem = async (props: {
  index: number;
  length: number;
  value: number;
  isRotate?: boolean;
}) => {
  const animValue = makeMutable(props.value);
  const screen = await render(
    <ThemeProvider theme={theme}>
      <PaginationItem
        index={props.index}
        length={props.length}
        animValue={animValue}
        backgroundColor="#123456"
        isRotate={props.isRotate}
      />
    </ThemeProvider>,
  );
  const container = screen.container.queryAll((node) => node.type === 'View');
  return { ...screen, outer: container[0], inner: container[1] };
};

// reanimated types getAnimatedStyle as taking no arguments, though it reads the
// animated style off the rendered node it is given
const readAnimatedStyle = getAnimatedStyle as unknown as (node: ReactTestInstance) => {
  transform: { translateX: number }[];
};

const translateXOf = (node: ReactTestInstance) => readAnimatedStyle(node).transform[0].translateX;

describe('PaginationItem', () => {
  it('draws a 10px dot, unrotated by default', async () => {
    const { outer, inner } = await renderItem({ index: 1, length: 3, value: 1 });

    expect(StyleSheet.flatten(outer.props.style)).toEqual(
      expect.objectContaining({
        height: 10,
        width: 10,
        borderRadius: 50,
        overflow: 'hidden',
        transform: [{ rotateZ: '0deg' }],
      }),
    );
    expect(StyleSheet.flatten(inner.props.style)).toEqual(
      expect.objectContaining({ backgroundColor: '#123456', borderRadius: 50, flex: 1 }),
    );
  });

  it('rotates the dot 90 degrees when isRotate is set', async () => {
    const { outer } = await renderItem({ index: 1, length: 3, value: 1, isRotate: true });

    expect(StyleSheet.flatten(outer.props.style).transform).toEqual([{ rotateZ: '90deg' }]);
  });

  it("centres the indicator when the carousel is on this item's index", async () => {
    const { inner } = await renderItem({ index: 1, length: 3, value: 1 });

    expect(translateXOf(inner)).toBe(0);
  });

  it('interpolates the indicator between neighbouring indexes', async () => {
    expect(translateXOf((await renderItem({ index: 1, length: 3, value: 0.5 })).inner)).toBe(-5);
    expect(translateXOf((await renderItem({ index: 1, length: 3, value: 1.5 })).inner)).toBe(5);
  });

  it("clamps the indicator to the dot's width when the carousel is far away", async () => {
    expect(translateXOf((await renderItem({ index: 1, length: 3, value: -4 })).inner)).toBe(-10);
    expect(translateXOf((await renderItem({ index: 1, length: 3, value: 9 })).inner)).toBe(10);
  });

  it('treats the first dot as following the last one when the carousel loops past the end', async () => {
    // value 2.5 with length 3 sits halfway between the last item and the wrap back to 0
    expect(translateXOf((await renderItem({ index: 0, length: 3, value: 2.5 })).inner)).toBe(-5);
    expect(translateXOf((await renderItem({ index: 0, length: 3, value: 3 })).inner)).toBe(0);
  });

  it('does not wrap a later dot past the end', async () => {
    expect(translateXOf((await renderItem({ index: 1, length: 3, value: 2.5 })).inner)).toBe(10);
  });
});

import { TabBarIcon } from '@app/navigation/tab-bar-icon';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, View } from 'react-native';

const renderIcon = async (focused: boolean) =>
  render(
    <ThemeProvider theme={theme}>
      <TabBarIcon focused={focused}>
        <View testID="glyph" />
      </TabBarIcon>
    </ThemeProvider>,
  );

// The circle is the outermost view; the icon is its only child.
const boxStyle = () => StyleSheet.flatten(screen.root?.props.style);

describe('TabBarIcon', () => {
  it('draws a 32x32 surfaceInteractive circle behind the icon when focused', async () => {
    await renderIcon(true);

    expect(boxStyle()).toMatchObject({ width: 32, height: 32, borderRadius: 16 });
    expect(boxStyle().backgroundColor).toBe(theme.lightColors?.surfaceInteractive);
  });

  it('draws no circle when not focused, in a box of the same size', async () => {
    await renderIcon(false);

    expect(boxStyle()).toMatchObject({ width: 32, height: 32 });
    expect(boxStyle().backgroundColor).toBeUndefined();
  });

  it('centres the icon it is given', async () => {
    await renderIcon(true);

    expect(boxStyle()).toMatchObject({ alignItems: 'center', justifyContent: 'center' });
    expect(screen.getByTestId('glyph')).toBeTruthy();
  });
});

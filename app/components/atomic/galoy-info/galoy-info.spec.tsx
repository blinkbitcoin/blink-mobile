import { GaloyInfo } from '@app/components/atomic/galoy-info';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import { Text as RNText, StyleSheet, type TextStyle, View } from 'react-native';

// GaloyInfo wraps its children in a Text itself.
const message = 'Funds may take a while';

const renderInfo = (isWarning?: boolean) =>
  render(
    <ThemeProvider theme={theme}>
      <GaloyInfo isWarning={isWarning}>{message}</GaloyInfo>
    </ThemeProvider>,
  );

const textColor = () =>
  (StyleSheet.flatten(screen.getByText('Funds may take a while').props.style) as TextStyle).color;

// The bar on the left is the first child of the outer row.
const barColor = () => {
  const [, bar] = screen.UNSAFE_getAllByType(View);
  return StyleSheet.flatten(bar.props.style).backgroundColor;
};

describe('GaloyInfo', () => {
  it('renders its children as p3 text', () => {
    renderInfo();

    const text = screen.getByText('Funds may take a while');
    expect(text).toBeTruthy();
    expect(StyleSheet.flatten(text.props.style)).toMatchObject({
      fontSize: 14,
      lineHeight: 18,
      overflow: 'hidden',
    });
    expect(screen.UNSAFE_getAllByType(RNText)).toHaveLength(1);
  });

  it('uses the blue accent for the bar and text by default', () => {
    renderInfo();

    expect(textColor()).toBe(light.blue5);
    expect(barColor()).toBe(light.blue5);
  });

  it('uses the warning colour for the bar and text when it is a warning', () => {
    renderInfo(true);

    expect(textColor()).toBe(light.warning);
    expect(barColor()).toBe(light.warning);
  });

  it('puts the text on a grey background', () => {
    renderInfo();

    const infoContainer = screen.UNSAFE_getAllByType(View)[2];
    expect(StyleSheet.flatten(infoContainer.props.style).backgroundColor).toBe(light.grey5);
  });
});

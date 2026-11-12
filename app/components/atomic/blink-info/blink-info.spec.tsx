import { BlinkInfo } from '@app/components/atomic/blink-info';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type TextStyle } from 'react-native';

// BlinkInfo wraps its children in a Text itself.
const message = 'Funds may take a while';

const renderInfo = async (isWarning?: boolean) =>
  render(
    <ThemeProvider theme={theme}>
      <BlinkInfo isWarning={isWarning}>{message}</BlinkInfo>
    </ThemeProvider>,
  );

const textColor = () =>
  (StyleSheet.flatten(screen.getByText('Funds may take a while').props.style) as TextStyle).color;

// The bar on the left is the first child of the outer row.
// Host instances of the given type, in render order.
const hostElements = (type: 'View' | 'Text') =>
  screen.container.queryAll((node) => node.type === type);

const barColor = () => {
  const [, bar] = hostElements('View');
  return StyleSheet.flatten(bar.props.style).backgroundColor;
};

describe('BlinkInfo', () => {
  it('renders its children as p3 text', async () => {
    await renderInfo();

    const text = screen.getByText('Funds may take a while');
    expect(text).toBeTruthy();
    expect(StyleSheet.flatten(text.props.style)).toMatchObject({
      fontSize: 14,
      lineHeight: 18,
      overflow: 'hidden',
    });
    expect(hostElements('Text')).toHaveLength(1);
  });

  it('uses the blue accent for the bar and text by default', async () => {
    await renderInfo();

    expect(textColor()).toBe(light.blue5);
    expect(barColor()).toBe(light.blue5);
  });

  it('uses the warning colour for the bar and text when it is a warning', async () => {
    await renderInfo(true);

    expect(textColor()).toBe(light.warning);
    expect(barColor()).toBe(light.warning);
  });

  it('puts the text on a grey background', async () => {
    await renderInfo();

    const infoContainer = hostElements('View')[2];
    expect(StyleSheet.flatten(infoContainer.props.style).backgroundColor).toBe(
      light.surfaceInteractive,
    );
  });
});

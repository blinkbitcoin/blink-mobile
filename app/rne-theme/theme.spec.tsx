import { dark, light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { Text, ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

type TextStyleFn = (
  props: { color?: string; type?: string; bold?: boolean },
  themeArg: { colors: Record<string, string> },
) => { style: Record<string, unknown> };

const textStyle = (props: { color?: string; type?: string; bold?: boolean }) => {
  const textStyleFn = theme.components?.Text as unknown as TextStyleFn | undefined;
  if (!textStyleFn) throw new Error('theme defines no Text component styles');
  return textStyleFn(props, { colors: light }).style;
};

const sizes = {
  h1: { fontSize: 24, lineHeight: 32 },
  h2: { fontSize: 20, lineHeight: 24 },
  p1: { fontSize: 18, lineHeight: 24 },
  p2: { fontSize: 16, lineHeight: 24 },
  p3: { fontSize: 14, lineHeight: 18 },
  p4: { fontSize: 12, lineHeight: 18 },
} as const;

describe('theme', () => {
  it('starts in light mode with the app palettes', () => {
    expect(theme.mode).toBe('light');
    expect(theme.lightColors).toMatchObject(light);
    expect(theme.darkColors).toMatchObject(dark);
  });

  it('rounds buttons into pills with fixed padding', () => {
    expect(theme.components?.Button).toEqual({
      containerStyle: { borderRadius: 50 },
      buttonStyle: { paddingHorizontal: 32, paddingVertical: 8, borderRadius: 50 },
    });
  });

  describe('Text', () => {
    it('defaults to the palette black in the regular font with no size', () => {
      expect(textStyle({})).toEqual({
        color: light.black,
        fontFamily: 'SourceSansPro-Regular',
      });
    });

    it('uses the colour passed on the element over the palette black', () => {
      expect(textStyle({ color: '#123456' }).color).toBe('#123456');
    });

    it.each(Object.entries(sizes))(
      'sizes %s text and keeps it regular weight unless bold',
      (type, size) => {
        expect(textStyle({ type })).toEqual({
          color: light.black,
          fontFamily: 'SourceSansPro-Regular',
          ...size,
          fontWeight: '400',
        });
        expect(textStyle({ type, bold: true })).toEqual({
          color: light.black,
          fontFamily: 'SourceSansPro-Regular',
          ...size,
          fontWeight: '600',
        });
      },
    );

    it('styles a rendered Text through the provider', async () => {
      await render(
        <ThemeProvider theme={theme}>
          <Text type="h1" bold>
            Hello
          </Text>
        </ThemeProvider>,
      );

      expect(StyleSheet.flatten(screen.getByText('Hello').props.style)).toMatchObject({
        color: light.black,
        fontFamily: 'SourceSansPro-Regular',
        fontSize: 24,
        lineHeight: 32,
        fontWeight: '600',
      });
    });
  });
});

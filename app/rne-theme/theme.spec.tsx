import { dark, light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import theme from '@app/rne-theme/theme';
import { Text, type TextProps, ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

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

const renderedStyle = async (props: TextProps) => {
  const { getByText } = await render(
    <ThemeProvider theme={theme}>
      <Text {...props}>text</Text>
    </ThemeProvider>,
  );
  return StyleSheet.flatten(getByText('text').props.style);
};

const types = ['h1', 'h2', 'p1', 'p2', 'p3', 'p4', undefined] as const;

describe('theme', () => {
  it('starts in light mode with the app palettes', () => {
    expect(theme.mode).toBe('light');
    expect(theme.lightColors).toMatchObject(light);
    expect(theme.darkColors).toMatchObject(dark);
  });

  it('rounds buttons into pills with fixed padding, their bold titles capped at the ceiling', () => {
    expect(theme.components?.Button).toEqual({
      titleProps: { maxFontSizeMultiplier: MAX_FONT_SIZE_MULTIPLIER },
      titleStyle: { fontFamily: fonts.bold },
      containerStyle: { borderRadius: 50 },
      buttonStyle: { paddingHorizontal: 32, paddingVertical: 8, borderRadius: 50 },
    });
  });

  it('caps typed text and placeholders at the ceiling, in the regular face', () => {
    expect(theme.components?.Input).toEqual({
      maxFontSizeMultiplier: MAX_FONT_SIZE_MULTIPLIER,
      inputStyle: { fontFamily: fonts.regular },
      errorStyle: { fontFamily: fonts.regular },
    });
  });

  describe('Text', () => {
    it('defaults to the palette black in the regular font with no size', () => {
      expect(textStyle({})).toEqual({
        color: light.textOnBackground,
        fontFamily: fonts.regular,
      });
    });

    it('uses the colour passed on the element over the palette black', () => {
      expect(textStyle({ color: '#123456' }).color).toBe('#123456');
    });

    it.each(Object.entries(sizes))('sizes %s text', (type, size) => {
      expect(textStyle({ type })).toMatchObject(size);
    });
  });
});

describe('theme Text', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Platform.OS = originalOS;
  });

  describe('on Android', () => {
    beforeEach(() => {
      Platform.OS = 'android';
    });

    for (const type of types) {
      it(`renders bold ${type ?? 'without a type'} with the bold face and no bold weight`, async () => {
        const style = await renderedStyle({ type, bold: true });

        expect(style.fontFamily).toBe(fonts.bold);
        // A weight of 700+ makes Android look for `SourceSansPro-Bold_bold.ttf` and fall back to Roboto
        expect(['normal', '400', undefined]).toContain(style.fontWeight);
      });
    }

    it('renders text that is not bold with the regular face', async () => {
      const style = await renderedStyle({ type: 'p2' });

      expect(style.fontFamily).toBe(fonts.regular);
      expect(['normal', '400', undefined]).toContain(style.fontWeight);
    });
  });

  describe('on iOS', () => {
    beforeEach(() => {
      Platform.OS = 'ios';
    });

    for (const type of types) {
      it(`renders bold ${type ?? 'without a type'} with the bold face at 700`, async () => {
        const style = await renderedStyle({ type, bold: true });

        expect(style.fontFamily).toBe(fonts.bold);
        expect(style.fontWeight).toBe('700');
      });
    }

    it('renders text that is not bold with the regular face and no weight', async () => {
      const style = await renderedStyle({ type: 'p2' });

      expect(style.fontFamily).toBe(fonts.regular);
      expect(style.fontWeight).toBeUndefined();
    });
  });
});

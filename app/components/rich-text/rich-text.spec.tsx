import { RichText } from '@app/components/rich-text';
import { fonts } from '@app/rne-theme/fonts';
import { ThemeProvider, useTheme } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { useEffect } from 'react';

type Palette = { textOnBackground: string; textMuted: string };

const ThemeProbe: React.FC<{ onColors: (colors: Palette) => void }> = ({ onColors }) => {
  const { colors } = useTheme().theme;
  useEffect(() => {
    onColors(colors);
  }, [onColors, colors]);
  return null;
};

const BIG_TEXT = { fontSize: 20 };

describe('RichText', () => {
  let themeColors: Palette | undefined;

  beforeEach(() => {
    themeColors = undefined;
  });

  const palette = () => {
    if (!themeColors) throw new Error('theme probe did not render');
    return themeColors;
  };

  const captureColors = (colors: Palette) => {
    themeColors = colors;
  };

  const renderRich = async (node: React.ReactElement) =>
    render(
      <ThemeProvider>
        <ThemeProbe onColors={captureColors} />
        {node}
      </ThemeProvider>,
    );

  it('renders plain text as a single body text in textMuted', async () => {
    const { getByText } = await renderRich(<RichText text="Just words" />);

    expect(getByText('Just words')).toHaveStyle({
      fontSize: 13,
      lineHeight: 18,
      color: palette().textMuted,
    });
  });

  it('renders <bold> segments bold and textOnBackground, keeping the surrounding text', async () => {
    const { getByText } = await renderRich(<RichText text="Keep <bold>this</bold> safe" />);

    expect(getByText('this')).toHaveStyle({
      fontFamily: fonts.bold,
      color: palette().textOnBackground,
    });
    expect(getByText('Keep this safe')).toBeTruthy();
  });

  it('renders <link> segments underlined', async () => {
    const { getByText } = await renderRich(<RichText text="Read <link>terms</link>" />);

    expect(getByText('terms')).toHaveStyle({
      textDecorationLine: 'underline',
      color: palette().textOnBackground,
    });
  });

  it("wires a caller-supplied tag's press handler and style", async () => {
    const onPress = jest.fn();
    const { getByText } = await renderRich(
      <RichText
        text="Tap <here>me</here> now"
        tags={{ here: { style: { color: '#abcdef' }, onPress } }}
      />,
    );

    await fireEvent.press(getByText('me'));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(getByText('me')).toHaveStyle({ color: '#abcdef' });
  });

  it('lets a caller override a built-in tag', async () => {
    const onPress = jest.fn();
    const { getByText } = await renderRich(
      <RichText text="<link>docs</link>" tags={{ link: { onPress } }} />,
    );

    await fireEvent.press(getByText('docs'));

    expect(onPress).toHaveBeenCalledTimes(1);
    // The override replaces the whole handler, so the underline goes with it.
    expect(getByText('docs')).not.toHaveStyle({ textDecorationLine: 'underline' });
  });

  it('still unwraps a tag nobody handles, unstyled and not pressable', async () => {
    const rendered = await renderRich(<RichText text="An <unknown>odd</unknown> tag" />);

    expect(rendered.getByText('An odd tag')).toBeTruthy();
    /** The nested host Text for the unwrapped span; a pressable one would carry onPress. */
    const inner = rendered.getByText('odd');
    expect(inner.props.onPress).toBeUndefined();
  });

  it('leaves mismatched tags as literal text', async () => {
    const { getByText } = await renderRich(<RichText text="a <bold>b</link> c" />);

    expect(getByText('a <bold>b</link> c')).toBeTruthy();
  });

  it("applies the caller's style on top of the body style", async () => {
    const { getByText } = await renderRich(<RichText text="Big" style={BIG_TEXT} />);

    expect(getByText('Big')).toHaveStyle({ fontSize: 20, lineHeight: 18 });
  });
});

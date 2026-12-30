import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { fonts } from '@app/rne-theme/fonts';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import theme from '@app/rne-theme/theme';
import { earnSectionHeaderOptions } from '@app/screens/earns-screen/earns-section';
import { DefaultTheme, ThemeProvider as NavigationThemeProvider } from '@react-navigation/native';
import { Button, Input, ListItem, SearchBar, ThemeProvider, useTheme } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Platform, StyleSheet, type TextStyle } from 'react-native';

/**
 * These draw their text with React Native's own Text or TextInput, which knows nothing
 * of the themed Text. With no face they draw the platform font: Roboto on Android (the
 * RNE Button title even names `sans-serif-medium`), the system font on iOS. On Android a
 * weight of 700 or more on a Source Sans Pro face is Roboto Bold too, so bold text must
 * carry no such weight.
 */

const BOLD_WEIGHTS = ['bold', '700', '800', '900'];

const LIST_TITLE = 'Title';
const LIST_SUBTITLE = 'Subtitle';

const withTheme = (node: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{node}</ThemeProvider>);

const flatten = (style: unknown): TextStyle => StyleSheet.flatten(style as TextStyle) ?? {};

// The navigator hands the options the theme's colors, so the title is built from them here.
const EarnHeaderTitle = () => {
  const {
    theme: { colors },
  } = useTheme();
  const { headerTitle } = earnSectionHeaderOptions(colors);

  return headerTitle({ children: 'Earn', tintColor: colors.staticWhite });
};

describe('native text faces', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    Platform.OS = 'android';
  });

  afterEach(() => {
    Platform.OS = originalOS;
  });

  it('draws the primary button label in the bold face', async () => {
    const { getByText } = await withTheme(<BlinkPrimaryButton title="Continue" />);
    const style = flatten(getByText('Continue').props.style);

    expect(style.fontFamily).toBe(fonts.bold);
    expect(BOLD_WEIGHTS).not.toContain(style.fontWeight);
  });

  it('draws the disabled primary button label in the bold face', async () => {
    const { getByText } = await withTheme(<BlinkPrimaryButton title="Continue" disabled />);
    const style = flatten(getByText('Continue').props.style);

    expect(style.fontFamily).toBe(fonts.bold);
    expect(BOLD_WEIGHTS).not.toContain(style.fontWeight);
  });

  it('draws the secondary button label in the bold face', async () => {
    const { getByText } = await withTheme(<BlinkSecondaryButton title="Cancel" />);
    const style = flatten(getByText('Cancel').props.style);

    expect(style.fontFamily).toBe(fonts.bold);
    expect(BOLD_WEIGHTS).not.toContain(style.fontWeight);
  });

  it('draws a plain button label in the bold face', async () => {
    const { getByText } = await withTheme(<Button title="Try again" />);

    expect(flatten(getByText('Try again').props.style).fontFamily).toBe(fonts.bold);
  });

  it('keeps a face the caller names on a button label', async () => {
    const { getByText } = await withTheme(
      <Button title="Skip" titleStyle={{ fontFamily: fonts.regular }} />,
    );

    expect(flatten(getByText('Skip').props.style).fontFamily).toBe(fonts.regular);
  });

  it('draws input text in the regular face', async () => {
    const { getByDisplayValue } = await withTheme(<Input value="satoshi" />);

    expect(flatten(getByDisplayValue('satoshi').props.style).fontFamily).toBe(fonts.regular);
  });

  // The theme gives Input both the text-size ceiling and the face. Two `Input` entries in
  // the theme object would let the second silently replace the first.
  it('keeps the text-size ceiling on input text alongside the face', async () => {
    const { getByDisplayValue } = await withTheme(<Input value="satoshi" />);
    const input = getByDisplayValue('satoshi');

    expect(input.props.maxFontSizeMultiplier).toBe(MAX_FONT_SIZE_MULTIPLIER);
    expect(flatten(input.props.style).fontFamily).toBe(fonts.regular);
  });

  // A `headerTitle` function gets no `headerTitleStyle`, and the library's HeaderTitle
  // otherwise names the platform font.
  const platforms = ['android', 'ios'] as const;
  platforms.forEach((os) => {
    it(`draws the Earn section header title in the bold face on ${os}`, async () => {
      Platform.OS = os;
      const { getByText } = await withTheme(
        <NavigationThemeProvider value={DefaultTheme}>
          <EarnHeaderTitle />
        </NavigationThemeProvider>,
      );
      const style = flatten(getByText('Earn').props.style);

      expect(style.fontFamily).toBe(fonts.bold);
      expect(style.fontSize).toBe(18);
      expect(BOLD_WEIGHTS).not.toContain(style.fontWeight);
    });
  });

  it('draws search bar text in the regular face', async () => {
    const { getByDisplayValue } = await withTheme(
      <SearchBar platform="default" value="coffee" onChangeText={jest.fn()} />,
    );

    expect(flatten(getByDisplayValue('coffee').props.style).fontFamily).toBe(fonts.regular);
  });

  it('draws list item titles and subtitles in the regular face', async () => {
    const { getByText } = await withTheme(
      <ListItem>
        <ListItem.Content>
          <ListItem.Title>{LIST_TITLE}</ListItem.Title>
          <ListItem.Subtitle>{LIST_SUBTITLE}</ListItem.Subtitle>
        </ListItem.Content>
      </ListItem>,
    );

    expect(flatten(getByText('Title').props.style).fontFamily).toBe(fonts.regular);
    expect(flatten(getByText('Subtitle').props.style).fontFamily).toBe(fonts.regular);
  });
});

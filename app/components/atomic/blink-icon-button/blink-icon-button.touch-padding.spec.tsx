import { BlinkIconButton } from '@app/components/atomic/blink-icon-button';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

const renderWithTheme = async (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

const callerMargins = StyleSheet.create({ close: { marginRight: 13, marginVertical: 2 } });

const buttonStyle = async (ui: React.ReactElement, testID = 'menu') =>
  StyleSheet.flatten((await renderWithTheme(ui)).getByTestId(testID).props.style);

const MARGINS = ['margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const;

/* A medium icon (24dp) sits in a 34dp circle. In the header that box is the whole touch
 * target: Android drops a touch outside the parent's bounds before `hitSlop` sees it, and
 * the native header item sizes itself to the margin box, so the growth must stay in it. */
describe('BlinkIconButton touchPadding', () => {
  it('grows the box by the padding on every side', async () => {
    const style = await buttonStyle(
      <BlinkIconButton
        accessibilityLabel="Menu"
        name="menu"
        size="medium"
        iconOnly
        touchPadding={7}
      />,
    );

    expect(style).toMatchObject({
      width: 48,
      height: 48,
      paddingTop: 7,
      paddingRight: 7,
      paddingBottom: 7,
      paddingLeft: 7,
    });
  });

  it('grows only the sides it is given', async () => {
    const style = await buttonStyle(
      <BlinkIconButton
        accessibilityLabel="Menu"
        name="menu"
        size="medium"
        iconOnly
        touchPadding={{ top: 7, right: 7, left: 7 }}
      />,
    );

    expect(style).toMatchObject({
      width: 48,
      height: 41,
      paddingTop: 7,
      paddingBottom: 0,
    });
  });

  it('never takes the growth back with negative margins', async () => {
    const style = await buttonStyle(
      <BlinkIconButton
        accessibilityLabel="Menu"
        name="menu"
        size="medium"
        iconOnly
        touchPadding={7}
      />,
    );

    for (const side of MARGINS) {
      expect(style[side] ?? 0).toBeGreaterThanOrEqual(0);
    }
  });

  it("keeps the caller's own margins as they are", async () => {
    const style = await buttonStyle(
      <BlinkIconButton
        accessibilityLabel="Close"
        name="close"
        size="medium"
        touchPadding={7}
        style={callerMargins.close}
      />,
      'close',
    );

    expect(style).toMatchObject({ width: 48, marginRight: 13, marginVertical: 2 });
  });

  /** Past the parent, `hitSlop` is drawn by the touchables inspector but never gets a
   *  touch, so with a real box it would only overstate the target. */
  it('drops hitSlop once the touch box is real', async () => {
    const { getByTestId } = await renderWithTheme(
      <BlinkIconButton
        accessibilityLabel="Menu"
        name="menu"
        size="medium"
        iconOnly
        touchPadding={7}
      />,
    );

    expect(getByTestId('menu').props.hitSlop).toBe(0);
  });

  it('keeps the 34dp box when no touch padding is asked for', async () => {
    const style = await buttonStyle(
      <BlinkIconButton accessibilityLabel="Menu" name="menu" size="medium" iconOnly />,
    );

    expect(style).toMatchObject({ width: 34, height: 34 });
    expect(style.paddingTop).toBeUndefined();
  });

  it('ignores the touch padding on a button with text, which lays out by its label', async () => {
    const style = await buttonStyle(
      <BlinkIconButton name="menu" size="medium" text="Menu" touchPadding={7} />,
      'Menu',
    );

    expect(style.width).toBeUndefined();
  });
});

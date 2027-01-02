import { BlinkIconButton } from '@app/components/atomic/blink-icon-button';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';

const renderButton = (text?: string) =>
  render(
    <ThemeProvider theme={theme}>
      {/* Ours requires a text or an accessibility label: without a text, the label names it. */}
      {text ? (
        <BlinkIconButton name="receive" size="large" text={text} />
      ) : (
        <BlinkIconButton name="receive" size="large" accessibilityLabel="Receive" />
      )}
    </ThemeProvider>,
  );

describe('BlinkIconButton', () => {
  it('shows the label it was given', async () => {
    await renderButton('Receive');

    expect(screen.getByText('Receive')).toBeTruthy();
  });

  /**
   * These labels name the home screen's primary actions, and they sit in a column barely
   * wider than the word. Uncapped, the OS text setting truncates them to "Re…", "Se…" and
   * "Sc…", which is the failure #4129 opens with: the actions stop being identifiable.
   * The label inherits the ceiling from the theme rather than declaring its own.
   */
  it('caps how far the OS text size carries its label', async () => {
    await renderButton('Receive');

    expect(screen.getByText('Receive').props.maxFontSizeMultiplier).toBe(MAX_FONT_SIZE_MULTIPLIER);
  });

  it('renders the icon alone when there is no label', async () => {
    await renderButton();

    expect(screen.queryByText('Receive')).toBeNull();
  });
});

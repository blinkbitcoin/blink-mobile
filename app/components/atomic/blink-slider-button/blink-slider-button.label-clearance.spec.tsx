import BlinkSliderButton from '@app/components/atomic/blink-slider-button/blink-slider-button';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

const renderSlider = (isLoading: boolean) =>
  render(
    <ThemeProvider theme={theme}>
      <BlinkSliderButton
        onSwipe={jest.fn()}
        initialText="Slide to send"
        loadingText="Sending"
        isLoading={isLoading}
      />
    </ThemeProvider>,
  );

const textStyle = (screen: Awaited<ReturnType<typeof render>>, text: string) =>
  StyleSheet.flatten(screen.getByText(text).props.style);

/* The knob rests on the left of the track, so only the idle label pads clear of it. Once
 * loading, the knob is gone and the loading label centres across the whole track. */
describe('BlinkSliderButton label clearance', () => {
  it('keeps the idle label clear of the knob', async () => {
    const style = textStyle(await renderSlider(false), 'Slide to send');

    expect(style).toMatchObject({ paddingLeft: 70, paddingRight: 12 });
  });

  it('leaves the loading label unpadded once the knob is gone', async () => {
    const style = textStyle(await renderSlider(true), 'Sending');

    expect(style.paddingLeft).toBeUndefined();
    expect(style.paddingRight).toBeUndefined();
  });
});

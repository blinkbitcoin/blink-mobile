import { BusyStateChip } from '@app/components/busy-state/busy-state-chip';
import { CHIP_GLYPH_SIZE, CHIP_SIZE } from '@app/components/busy-state/config';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text, type ViewStyle } from 'react-native';

const renderChip = () =>
  render(
    <ThemeProvider theme={theme}>
      <BusyStateChip icon={<Text>glyph</Text>} />
    </ThemeProvider>,
  );

/** The chip, then the glyph box inside it. */
const views = () =>
  screen.container
    .queryAll((node) => node.type === 'View')
    .map((node) => StyleSheet.flatten(node.props.style) as ViewStyle);

describe('BusyStateChip', () => {
  it('draws a round surface-coloured chip without elevation', async () => {
    await renderChip();

    const [chip] = views();
    expect(chip).toEqual({
      width: CHIP_SIZE,
      height: CHIP_SIZE,
      borderRadius: CHIP_SIZE / 2,
      backgroundColor: light.surfaceInteractive,
      alignItems: 'center',
      justifyContent: 'center',
    });
  });

  it('centres the glyph in a glyph-sized box', async () => {
    await renderChip();

    const [, glyph] = views();
    expect(glyph).toEqual({
      width: CHIP_GLYPH_SIZE,
      height: CHIP_GLYPH_SIZE,
      alignItems: 'center',
      justifyContent: 'center',
    });
    expect(screen.getByText('glyph')).toBeTruthy();
  });
});

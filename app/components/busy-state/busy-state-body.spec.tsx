import { BusyStateBody } from '@app/components/busy-state/busy-state-body';
import { SCREEN_PADDING, TEXT_BLOCK_WIDTH } from '@app/components/busy-state/config';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, Text } from 'react-native';

type Props = React.ComponentProps<typeof BusyStateBody>;

const renderBody = (props: Partial<Props> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <BusyStateBody
        pictogram={<Text>pictogram</Text>}
        title="Working on it"
        body="Almost there"
        testIdPrefix="busy-state"
        textAccessibility={{ accessible: true, accessibilityRole: 'progressbar' }}
        {...props}
      />
    </ThemeProvider>,
  );

const styleOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe('BusyStateBody', () => {
  it('shows the title in bold h2 and the body below it, both centred', async () => {
    await renderBody();

    expect(screen.getByTestId('busy-state-title')).toHaveTextContent('Working on it');
    expect(styleOf('busy-state-title')).toMatchObject({
      color: light.textOnBackground,
      textAlign: 'center',
      fontSize: 20,
      fontWeight: '700',
    });
    expect(screen.getByTestId('busy-state-body')).toHaveTextContent('Almost there');
    expect(styleOf('busy-state-body')).toMatchObject({
      color: light.textSecondary,
      textAlign: 'center',
      fontSize: 14,
    });
  });

  it('lets the title stand alone without a body', async () => {
    await renderBody({ body: undefined });

    expect(screen.getByTestId('busy-state-title')).toBeTruthy();
    expect(screen.queryByTestId('busy-state-body')).toBeNull();
  });

  it('prefixes its test IDs with the caller’s prefix', async () => {
    await renderBody({ testIdPrefix: 'busy-state-error' });

    expect(screen.getByTestId('busy-state-error-scroll')).toBeTruthy();
    expect(screen.getByTestId('busy-state-error-title')).toBeTruthy();
    expect(screen.getByTestId('busy-state-error-body')).toBeTruthy();
  });

  it('hides the decorative pictogram from screen readers', async () => {
    await renderBody();

    const pictogram = screen.getByText('pictogram', { includeHiddenElements: true }).parent;
    expect(pictogram?.props).toMatchObject({
      accessible: false,
      importantForAccessibility: 'no-hide-descendants',
      accessibilityElementsHidden: true,
    });
  });

  it('announces the text block as the caller says', async () => {
    await renderBody({ textAccessibility: { accessible: true, accessibilityRole: 'alert' } });

    const block = screen.getByTestId('busy-state-title').parent;
    expect(block?.props).toMatchObject({ accessible: true, accessibilityRole: 'alert' });
    expect(StyleSheet.flatten(block?.props.style)).toMatchObject({ width: TEXT_BLOCK_WIDTH });
  });

  it('reserves the overlay at both ends so the column stays centred', async () => {
    await renderBody({ overlayInset: 120 });

    const scroll = screen.getByTestId('busy-state-scroll');
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
      paddingTop: 120,
      paddingBottom: SCREEN_PADDING + 120,
      paddingHorizontal: SCREEN_PADDING,
    });
  });

  it('reserves nothing without an overlay', async () => {
    await renderBody();

    const scroll = screen.getByTestId('busy-state-scroll');
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
      paddingTop: 0,
      paddingBottom: SCREEN_PADDING,
    });
  });
});

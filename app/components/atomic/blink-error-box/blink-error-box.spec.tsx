import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { dark, light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

const renderInMode = async (mode: 'light' | 'dark', ui: React.ReactElement) =>
  render(<ThemeProvider theme={{ ...theme, mode }}>{ui}</ThemeProvider>);

// Phosphor icons are composite components that turn size/weight into SVG
// geometry, so stand each one in with a host element carrying the props
// BlinkIcon handed it.
jest.mock('phosphor-react-native', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual<Record<string, unknown>>('phosphor-react-native');
  return Object.fromEntries(
    Object.keys(actual).map((key) => [
      key,
      (props: Record<string, unknown>) => ReactActual.createElement('PhosphorIcon', props),
    ]),
  );
});

const iconProps = (view: Awaited<ReturnType<typeof render>>) =>
  view.container.queryAll((node) => node.props.testID === 'icon-warning')[0]?.props;

describe('BlinkErrorBox', () => {
  it('shows the message with a warning icon in the error colour in light mode', async () => {
    const view = await renderInMode('light', <BlinkErrorBox errorMessage="Something failed" />);

    const message = view.getByText('Something failed');
    expect(StyleSheet.flatten(message.props.style)).toMatchObject({
      color: light.error,
      marginLeft: 4,
      flex: 1,
    });
    expect(iconProps(view)).toMatchObject({ size: 14, color: light.error });
  });

  it('uses the theme black for the message and icon in dark mode', async () => {
    const view = await renderInMode('dark', <BlinkErrorBox errorMessage="Something failed" />);

    const message = view.getByText('Something failed');
    expect(StyleSheet.flatten(message.props.style).color).toBe(dark.textOnBackground);
    expect(iconProps(view)).toMatchObject({ color: dark.textOnBackground });
  });

  it('draws the box on the error background', async () => {
    const view = await renderInMode('light', <BlinkErrorBox errorMessage="Oops" />);

    const json = view.toJSON();
    if (!json || Array.isArray(json)) throw new Error('expected a single root element');
    expect(StyleSheet.flatten(json.props.style)).toMatchObject({
      flexDirection: 'row',
      borderRadius: 12,
      backgroundColor: light.errorBackground,
    });
  });

  it('omits the icon when noIcon is set', async () => {
    const view = await renderInMode('light', <BlinkErrorBox errorMessage="Oops" noIcon />);

    expect(view.getByText('Oops')).toBeTruthy();
    expect(iconProps(view)).toBeUndefined();
  });
});

/** The Send error row under the amount: the warning glyph, P3's own 18 line so one line
 *  fills its 24 slot; one line sits centred, a wrapped one reads left-aligned. The plain
 *  unfilled line keeps its info look. */
describe("BlinkErrorBox's centred line", () => {
  const unfilled = async (centered?: boolean, isWarning?: boolean) => {
    const view = await renderInMode(
      'light',
      <BlinkErrorBox
        errorMessage="Low funds"
        filled={false}
        centered={centered}
        isWarning={isWarning}
      />,
    );
    const text = view.getByText('Low funds');
    let row = text.parent;
    while (row && (row.type as string) !== 'View') row = row.parent;
    const [icon] = view.container.queryAll((node) =>
      String(node.props.testID ?? '').startsWith('icon-'),
    );
    return {
      icon: String(icon?.props.testID).replace(/^icon-/, ''),
      iconColor: icon?.props.color,
      row: StyleSheet.flatten(row?.props.style),
      text: StyleSheet.flatten(text.props.style),
    };
  };

  /** The text hugs its width rather than filling the row, so the row centres one line with
   *  its glyph, and a wrapped message keeps a straight left edge. */
  it('centres the warning glyph and a hugging, left-aligned message on an 18 line', async () => {
    const { icon, row, text } = await unfilled(true);

    expect(icon).toBe('warning');
    expect(row.justifyContent).toBe('center');
    expect(text).toMatchObject({ textAlign: 'left', lineHeight: 18, flexShrink: 1 });
    expect(text.flex).toBeUndefined();
  });

  it('draws an alert in the warning colour and an error in the error colour', async () => {
    const warning = await unfilled(true, true);
    const error = await unfilled(true);

    expect(warning.iconColor).toBe(light.warning);
    expect(warning.text.color).toBe(light.warning);
    expect(error.iconColor).toBe(light.error);
    expect(error.text.color).toBe(light.error);
  });

  it('leaves the plain unfilled line as it was', async () => {
    const { icon, row, text } = await unfilled();

    expect(icon).toBe('info');
    expect(row.justifyContent).toBe('flex-start');
    expect(text).toMatchObject({ textAlign: 'left', lineHeight: 20 });
  });
});

/** Send's line under the amount opens its sheet again on a tap (blink-wip#2357). */
describe("BlinkErrorBox's tappable line", () => {
  it('is a button that tells a screen reader what the tap does', async () => {
    const onPress = jest.fn();
    const screen = await renderInMode(
      'light',
      <BlinkErrorBox
        errorMessage="Something went wrong"
        filled={false}
        centered
        onPress={onPress}
        pressHint="Shows the details"
      />,
    );

    const button = screen.getByRole('button');
    expect(button.props.accessibilityHint).toBe('Shows the details');
    await fireEvent.press(screen.getByText('Something went wrong'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is no button without an action', async () => {
    const screen = await renderInMode(
      'light',
      <BlinkErrorBox errorMessage="Low funds" filled={false} centered />,
    );

    expect(screen.queryByRole('button')).toBeNull();
  });
});

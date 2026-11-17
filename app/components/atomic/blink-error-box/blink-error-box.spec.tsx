import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { dark, light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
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

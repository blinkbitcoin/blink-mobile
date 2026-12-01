import { GaloyErrorBox } from '@app/components/atomic/galoy-error-box';
import { dark, light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

const renderInMode = (mode: 'light' | 'dark', ui: React.ReactElement) =>
  render(<ThemeProvider theme={{ ...theme, mode }}>{ui}</ThemeProvider>);

const iconProps = (view: ReturnType<typeof render>) =>
  view.UNSAFE_root.findAll((node) => node.props.testID === 'icon-warning')[0]?.props;

describe('GaloyErrorBox', () => {
  it('shows the message with a warning icon in the error colour in light mode', () => {
    const view = renderInMode('light', <GaloyErrorBox errorMessage="Something failed" />);

    const message = view.getByText('Something failed');
    expect(StyleSheet.flatten(message.props.style)).toMatchObject({
      color: light.error,
      marginLeft: 4,
      flex: 1,
    });
    expect(iconProps(view)).toMatchObject({ size: 14, color: light.error });
  });

  it('uses the theme black for the message and icon in dark mode', () => {
    const view = renderInMode('dark', <GaloyErrorBox errorMessage="Something failed" />);

    const message = view.getByText('Something failed');
    expect(StyleSheet.flatten(message.props.style).color).toBe(dark.black);
    expect(iconProps(view)).toMatchObject({ color: dark.black });
  });

  it('draws the box on the error background', () => {
    const view = renderInMode('light', <GaloyErrorBox errorMessage="Oops" />);

    const json = view.toJSON();
    if (!json || Array.isArray(json)) throw new Error('expected a single root element');
    expect(StyleSheet.flatten(json.props.style)).toMatchObject({
      flexDirection: 'row',
      borderRadius: 8,
      backgroundColor: light.error9,
    });
  });

  it('omits the icon when noIcon is set', () => {
    const view = renderInMode('light', <GaloyErrorBox errorMessage="Oops" noIcon />);

    expect(view.getByText('Oops')).toBeTruthy();
    expect(iconProps(view)).toBeUndefined();
  });
});

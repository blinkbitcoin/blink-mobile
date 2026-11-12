import { headerCloseControlOptions } from '@app/components/header-close-control';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { common: { close: () => 'Close' } } }),
}));

type IconButtonProps = {
  accessibilityLabel: string;
  onPress: () => void;
  name: string;
  size: string;
  backgroundColor: string;
  style: object;
  touchPadding?: number;
};

const mockIconButtonProps = jest.fn<void, [IconButtonProps]>();
jest.mock('@app/components/atomic/blink-icon-button', () => {
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIconButton: (props: IconButtonProps) => {
      mockIconButtonProps(props);
      return React.createElement(Pressable, {
        onPress: props.onPress,
        testID: `icon-button-${props.name}`,
      });
    },
  };
});

const renderElement = async (element: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{element}</ThemeProvider>);

const lastIconButtonProps = () => mockIconButtonProps.mock.calls.at(-1)?.[0];

describe('headerCloseControlOptions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('emits both the Android headerRight and the iOS no-glass item', () => {
    const options = headerCloseControlOptions();

    expect(typeof options.headerRight).toBe('function');
    const items = options.unstable_headerRightItems?.({ canGoBack: false });
    expect(items).toHaveLength(1);
    expect(items?.[0]).toEqual(
      expect.objectContaining({ type: 'custom', hidesSharedBackground: true }),
    );
  });

  it('navigates to Primary by default when the close button is pressed', async () => {
    const options = headerCloseControlOptions();
    const { getByTestId } = await renderElement(
      options.headerRight?.({ canGoBack: false }) as React.ReactElement,
    );

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(mockNavigate).toHaveBeenCalledWith('Primary');
  });

  it('navigates to Primary when given options without a destination', async () => {
    const options = headerCloseControlOptions({});
    const { getByTestId } = await renderElement(
      options.headerRight?.({ canGoBack: false }) as React.ReactElement,
    );

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(mockNavigate).toHaveBeenCalledWith('Primary');
  });

  it('navigates to the given destination', async () => {
    const options = headerCloseControlOptions({ navigateTo: 'settings' });
    const { getByTestId } = await renderElement(
      options.headerRight?.({ canGoBack: false }) as React.ReactElement,
    );

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('settings');
  });

  it("renders the iOS item's element with the same destination", async () => {
    const options = headerCloseControlOptions({ navigateTo: 'settings' });
    const [item] = options.unstable_headerRightItems?.({ canGoBack: false }) ?? [];
    const { getByTestId } = await renderElement((item as { element: React.ReactElement }).element);

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(mockNavigate).toHaveBeenCalledWith('settings');
  });

  it('falls back to Primary inside the button itself when the destination is cleared', async () => {
    // The button is not exported; cloning the rendered element is the only way to
    // hand it an undefined destination and reach its own default.
    const element = headerCloseControlOptions().headerRight?.({
      canGoBack: false,
    }) as React.ReactElement<{ navigateTo?: string }>;
    const { getByTestId } = await renderElement(
      React.cloneElement(element, { navigateTo: undefined }),
    );

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(mockNavigate).toHaveBeenCalledWith('Primary');
  });

  it('renders a medium close icon on the grey5 background with a right margin', async () => {
    const options = headerCloseControlOptions();
    await renderElement(options.headerRight?.({ canGoBack: false }) as React.ReactElement);

    const props = lastIconButtonProps();
    expect(props?.name).toBe('close');
    expect(props?.size).toBe('medium');
    expect(props?.accessibilityLabel).toBe('Close');
    expect(props?.backgroundColor).toBe(theme.lightColors?.surfaceInteractive);
    // The 48dp touch box puts the circle 7dp in from its right edge; the margin gives
    // those 7dp back, so the circle stays 20dp from the screen edge.
    expect(props?.touchPadding).toBe(7);
    expect(StyleSheet.flatten(props?.style)).toEqual({ marginRight: 13 });
  });
});

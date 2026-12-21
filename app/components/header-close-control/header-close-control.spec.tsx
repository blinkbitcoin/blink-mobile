import { headerCloseControlOptions } from '@app/components/header-close-control';
import theme from '@app/rne-theme/theme';
import { StackActions } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, dispatch: mockDispatch }),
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

  /** Navigating from the end of a flow stacks a second Home over the screens it closes. */
  it('pops back to the Home under it when the screen ends a flow', async () => {
    const options = headerCloseControlOptions({ shouldPopTo: true });
    const { getByTestId } = await renderElement(
      options.headerRight?.({ canGoBack: false }) as React.ReactElement,
    );

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(mockDispatch).toHaveBeenCalledWith(StackActions.popTo('Primary'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('pops back to the route it is given', async () => {
    const options = headerCloseControlOptions({ navigateTo: 'settings', shouldPopTo: true });
    const { getByTestId } = await renderElement(
      options.headerRight?.({ canGoBack: false }) as React.ReactElement,
    );

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(mockDispatch).toHaveBeenCalledWith(StackActions.popTo('settings'));
  });

  it('renders a medium close icon on the interactive surface with its circle 20dp from the edge', async () => {
    const options = headerCloseControlOptions();
    await renderElement(options.headerRight?.({ canGoBack: false }) as React.ReactElement);

    const props = lastIconButtonProps();
    expect(props?.name).toBe('close');
    expect(props?.size).toBe('medium');
    expect(props?.accessibilityLabel).toBe('Close');
    expect(props?.backgroundColor).toBe(theme.lightColors?.surfaceInteractive);
    // The native header item is sized to the button's margin box, and a touch outside it
    // never reaches the button, so the whole 48dp box is padding, with no margin. The
    // header insets its right item by 16, so 4 of padding on the right puts the circle
    // 20dp from the edge and the left takes the rest of the box.
    expect(props?.touchPadding).toEqual({ top: 7, bottom: 7, right: 4, left: 10 });
    expect(props?.style).toBeUndefined();
  });
});

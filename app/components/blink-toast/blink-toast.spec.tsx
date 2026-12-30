import { BlinkToast } from '@app/components/blink-toast/blink-toast';
import { dark, light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Platform, StyleSheet, type TextStyle } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

const mockWindow = { width: 360, height: 800, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

type ToastRenderer = (params: {
  text1?: string;
  text2?: string;
  onPress?: () => void;
  hide?: () => void;
}) => React.ReactNode;

const mockToastProps: {
  config?: Record<string, ToastRenderer>;
  topOffset?: number;
} = {};

jest.mock('react-native-toast-message', () => {
  const { View } = jest.requireActual('react-native');
  const MockToast = (props: { config: Record<string, ToastRenderer>; topOffset: number }) => {
    mockToastProps.config = props.config;
    mockToastProps.topOffset = props.topOffset;
    return <View testID="toast" />;
  };
  MockToast.show = jest.fn();
  MockToast.hide = jest.fn();

  return { __esModule: true, default: MockToast };
});

const mockInsets = { top: 24, bottom: 0, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => mockInsets,
}));

jest.mock('@app/components/atomic/blink-icon', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    BlinkIcon: (props: { name: string; color: string; size: number }) => (
      <View testID="toast-icon" {...props} />
    ),
  };
});

const MESSAGE = 'Address copied';

const renderToast = async (
  type: string,
  mode: 'light' | 'dark' = 'dark',
  params: { text1?: string; text2?: string } = { text1: 'Title', text2: MESSAGE },
) => {
  await render(<BlinkToast />);
  return render(
    // The production theme, so its Text config (font family, type scale weights)
    // applies exactly as it does in the app.
    <ThemeProvider theme={createTheme({ ...theme, mode })}>
      {mockToastProps.config?.[type](params)}
    </ThemeProvider>,
  );
};

const flatStyle = (element: ReactTestInstance): TextStyle =>
  StyleSheet.flatten(element.props.style);

describe('BlinkToast', () => {
  const platform = Platform.OS;

  beforeEach(() => {
    mockInsets.top = 24;
    mockInsets.left = 0;
    mockInsets.right = 0;
    mockWindow.width = 360;
    Platform.OS = platform;
  });

  afterAll(() => {
    Platform.OS = platform;
  });

  it('renders without crashing', async () => {
    const { getByTestId } = await render(<BlinkToast />);
    expect(getByTestId('toast')).toBeTruthy();
  });

  it('registers a renderer for success, error and warning', async () => {
    await render(<BlinkToast />);
    expect(Object.keys(mockToastProps.config ?? {}).sort()).toEqual([
      'error',
      'success',
      'warning',
    ]);
  });

  describe('top offset', () => {
    const cases = [
      { device: 'no inset', top: 0, expected: 40 },
      { device: 'Android status bar', top: 24, expected: 64 },
      { device: 'iPhone Dynamic Island', top: 59, expected: 99 },
    ];

    cases.forEach(({ device, top, expected }) => {
      it(`sits 40 below the safe-area inset (${device})`, async () => {
        mockInsets.top = top;
        await render(<BlinkToast />);
        expect(mockToastProps.topOffset).toBe(expected);
      });
    });
  });

  it('does not add the status bar again inside an Android modal', async () => {
    mockInsets.top = 24;
    Platform.OS = 'android';
    await render(<BlinkToast inModal />);
    expect(mockToastProps.topOffset).toBe(40);
  });

  it("pulls a modal toast out to the window so the inset is not the modal's percent margin", async () => {
    const { getByTestId } = await render(<BlinkToast inModal />);

    expect(flatStyle(getByTestId('toast-host'))).toMatchObject({
      position: 'absolute',
      top: -18,
      left: -18,
      right: -18,
      bottom: -18,
    });
    expect(getByTestId('toast-host').props.pointerEvents).toBe('box-none');
  });

  it('dismisses when the row is pressed', async () => {
    const hide = jest.fn();
    const onPress = jest.fn();
    await render(<BlinkToast />);
    const { getByTestId } = await render(
      <ThemeProvider theme={createTheme({ ...theme, mode: 'dark' })}>
        {mockToastProps.config?.success({
          text1: 'Title',
          text2: MESSAGE,
          hide,
          onPress,
        })}
      </ThemeProvider>,
    );

    await fireEvent.press(getByTestId('toast-success'));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('caps and centres the row on a tablet', async () => {
    mockWindow.width = 768;
    await render(<BlinkToast />);
    const { getByTestId } = await render(
      <ThemeProvider theme={createTheme({ ...theme, mode: 'dark' })}>
        {mockToastProps.config?.success({ text1: 'Title', text2: MESSAGE })}
      </ThemeProvider>,
    );

    expect(flatStyle(getByTestId('toast-success'))).toMatchObject({
      marginLeft: 144,
      marginRight: 144,
    });
  });

  const variants = [
    { type: 'success', icon: 'check-circle', accent: '_green' },
    { type: 'error', icon: 'warning-circle', accent: 'red' },
    { type: 'warning', icon: 'warning', accent: 'warning' },
  ] as const;

  variants.forEach(({ type, icon, accent }) => {
    describe(`${type} toast`, () => {
      it('renders the message as a row with no title', async () => {
        const { getByTestId, getByText, queryByText } = await renderToast(type);

        expect(getByTestId(`toast-${type}`)).toBeTruthy();
        expect(getByText(MESSAGE)).toBeTruthy();
        expect(queryByText('Title')).toBeNull();
      });

      it('announces the title and message as one alert', async () => {
        const { getByTestId } = await renderToast(type);
        const row = getByTestId(`toast-${type}`);

        expect(row.props.accessible).toBe(true);
        expect(row.props.accessibilityRole).toBe('alert');
        expect(row.props.accessibilityLabel).toBe(`Title. ${MESSAGE}`);
      });

      it('shows the title when the message is empty', async () => {
        const { getByTestId, getByText } = await renderToast(type, 'dark', {
          text1: 'Title',
          text2: '',
        });

        expect(getByText('Title')).toBeTruthy();
        expect(getByTestId(`toast-${type}`).props.accessibilityLabel).toBe('Title');
      });

      it('shows the whole message without a line limit', async () => {
        const { getByText } = await renderToast(type);

        expect(getByText(MESSAGE).props.numberOfLines).toBeUndefined();
      });

      it('wraps a long message inside the row instead of running past the border', async () => {
        const { getByText } = await renderToast(type);

        expect(flatStyle(getByText(MESSAGE)).flex).toBe(1);
      });

      it('drops Android font padding so the message centres on the icon', async () => {
        const { getByText } = await renderToast(type);

        expect(flatStyle(getByText(MESSAGE)).includeFontPadding).toBe(false);
      });

      it(`uses the ${icon} icon at 18, in the accent colour`, async () => {
        const { getByTestId } = await renderToast(type);
        const iconElement = getByTestId('toast-icon');

        expect(iconElement.props.name).toBe(icon);
        expect(iconElement.props.size).toBe(18);
        expect(iconElement.props.color).toBe(dark[accent]);
      });

      it('draws the row with its geometry, border and background', async () => {
        const { getByTestId } = await renderToast(type);

        expect(flatStyle(getByTestId(`toast-${type}`))).toMatchObject({
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'stretch',
          gap: 12,
          marginLeft: 20,
          marginRight: 20,
          paddingHorizontal: 12,
          paddingVertical: 14,
          borderWidth: 1,
          borderRadius: 12,
          borderColor: dark[accent],
          backgroundColor: dark.surfaceStatic,
        });
      });

      it('always sets the message in Source Sans Pro Bold, without a synthesised weight', async () => {
        const { getByText } = await renderToast(type);
        const style = flatStyle(getByText(MESSAGE));

        expect(style).toMatchObject({
          fontFamily: 'SourceSansPro-Bold',
          fontSize: 16,
          lineHeight: 22,
        });
        expect(style.fontWeight).toBeUndefined();
      });

      it('keeps the message in the foreground colour, not the accent', async () => {
        const { getByText } = await renderToast(type);

        expect(flatStyle(getByText(MESSAGE)).color).toBe(dark.textOnBackground);
      });

      it('follows the light theme', async () => {
        const { getByTestId, getByText } = await renderToast(type, 'light');

        expect(flatStyle(getByTestId(`toast-${type}`))).toMatchObject({
          backgroundColor: light.surfaceStatic,
          borderColor: light[accent],
        });
        expect(getByTestId('toast-icon').props.color).toBe(light[accent]);
        expect(flatStyle(getByText(MESSAGE)).color).toBe(light.textOnBackground);
      });
    });
  });
});

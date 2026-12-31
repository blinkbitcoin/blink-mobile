import { BlinkEditButton, BlinkIconButton } from '@app/components/atomic/blink-icon-button';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import type { TestInstance } from 'test-renderer';

const renderWithTheme = async (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

type View = Awaited<ReturnType<typeof render>>;
type Props = Record<string, unknown>;

/** BlinkIcon records the props the button hands it and still renders for real. */
const mockIconProps = jest.fn<void, [Props]>();
jest.mock('@app/components/atomic/blink-icon/blink-icon', () => {
  const actual = jest.requireActual('@app/components/atomic/blink-icon/blink-icon');
  return {
    ...actual,
    BlinkIcon: (props: Props) => {
      mockIconProps(props);
      return <actual.BlinkIcon {...props} />;
    },
  };
});

/** The real Pressable is wrapped to record its props: the host view only carries the style
 *  resolved for the current press state, not the hit slop or the style callback. The registry
 *  instance is the one the component reads Pressable from (a namespace import would be an
 *  interop copy the spy cannot reach). */
const reactNative = jest.requireActual<typeof import('react-native')>('react-native');
const RealPressable = reactNative.Pressable;
const pressableCalls: Props[] = [];
const RecordingPressable = ({ ref, ...props }: React.ComponentProps<typeof RealPressable>) => {
  pressableCalls.push(props);
  return <RealPressable ref={ref} {...props} />;
};

beforeEach(() => {
  mockIconProps.mockClear();
  pressableCalls.length = 0;
  jest
    .spyOn(reactNative as unknown as { Pressable: unknown }, 'Pressable', 'get')
    .mockReturnValue(RecordingPressable);
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** The props of the button's Pressable as last rendered. */
const pressableProps = (): Props => {
  const props = pressableCalls[pressableCalls.length - 1];
  if (!props) throw new Error('No Pressable was rendered');
  return props;
};

/** The props of the icon as last rendered. */
const iconProps = (): Props => {
  const { calls } = mockIconProps.mock;
  if (calls.length === 0) throw new Error('No BlinkIcon was rendered');
  return calls[calls.length - 1][0];
};

/** The RN jest preset renders ActivityIndicator as a host element carrying its props. */
const theOnlySpinner = (view: View): TestInstance => {
  const spinners = view.container.queryAll((node) => node.type === 'ActivityIndicator');
  expect(spinners).toHaveLength(1);
  return spinners[0];
};

describe('BlinkIconButton', () => {
  describe('sizing', () => {
    it.each([
      ['small', 16, 23],
      ['medium', 24, 34],
      ['large', 36, 51],
    ] as const)(
      'maps the %s preset to a %ipx icon in a %ipx circle',
      async (size, iconSize, container) => {
        await renderWithTheme(
          <BlinkIconButton accessibilityLabel="Info" name="info" size={size} />,
        );

        expect(iconProps()).toMatchObject({
          name: 'info',
          size: iconSize,
          containerSize: undefined,
        });
        expect(pressableProps().hitSlop).toBe(container / 2);
        expect(StyleSheet.flatten(pressableProps().style as StyleProp<ViewStyle>)).toEqual({
          width: container,
          height: container,
        });
      },
    );

    it('uses a numeric size for both the icon and its container', async () => {
      await renderWithTheme(<BlinkIconButton accessibilityLabel="Info" name="info" size={40} />);

      expect(iconProps()).toMatchObject({ size: 40, containerSize: 40 });
      expect(StyleSheet.flatten(pressableProps().style as StyleProp<ViewStyle>)).toEqual({
        width: 40,
        height: 40,
      });
    });

    it('lets iconSize override the icon size while keeping the numeric container', async () => {
      await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size={40} iconSize={18} />,
      );

      expect(iconProps()).toMatchObject({ size: 18, containerSize: 40 });
    });

    it('sizes the container from iconSize for a preset size', async () => {
      await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="small" iconSize={30} />,
      );

      expect(iconProps().size).toBe(30);
      expect(pressableProps().hitSlop).toBe(21);
    });
  });

  describe('label', () => {
    it('renders the text label, drops the hit slop and is identified by the text', async () => {
      const view = await renderWithTheme(
        <BlinkIconButton name="info" size="medium" text="Details" />,
      );

      const label = view.getByText('Details');
      expect(label.props.numberOfLines).toBe(1);
      expect(StyleSheet.flatten(label.props.style)).toMatchObject({
        marginTop: 8,
        opacity: 1,
        textAlign: 'center',
        fontSize: 11,
      });
      expect(pressableProps().hitSlop).toBe(0);
      expect(StyleSheet.flatten(pressableProps().style as StyleProp<ViewStyle>)).toEqual({
        alignItems: 'center',
      });
      expect(view.getByTestId('Details')).toBeTruthy();
      // Screen readers read the text itself, not a label copied from the test ID.
      expect(pressableProps().accessibilityLabel).toBeUndefined();
    });

    it('is identified by the icon name when there is no text', async () => {
      const view = await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" />,
      );

      expect(view.getByTestId('info')).toBeTruthy();
    });

    it('is a button named by its accessibility label when it shows only an icon', async () => {
      const view = await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Close" name="close" size="medium" />,
      );

      expect(view.getByRole('button', { name: 'Close' })).toBeTruthy();
    });

    it('is a button named by its text when it has text', async () => {
      const view = await renderWithTheme(
        <BlinkIconButton name="info" size="medium" text="Details" />,
      );

      expect(view.getByRole('button', { name: 'Details' })).toBeTruthy();
    });

    it('dims the label when disabled', async () => {
      const view = await renderWithTheme(
        <BlinkIconButton name="info" size="medium" text="Details" disabled />,
      );

      expect(StyleSheet.flatten(view.getByText('Details').props.style).opacity).toBe(0.7);
    });
  });

  describe('icon colours', () => {
    it('shows a grey filled icon by default', async () => {
      await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" />,
      );

      expect(iconProps()).toMatchObject({
        color: light.accent,
        backgroundColor: light.neutral,
      });
      expect(iconProps().opacity).toBeUndefined();
    });

    it('uses custom colours when not pressed', async () => {
      await renderWithTheme(
        <BlinkIconButton
          accessibilityLabel="Info"
          name="info"
          size="medium"
          color="red"
          backgroundColor="blue"
        />,
      );

      expect(iconProps()).toMatchObject({ color: 'red', backgroundColor: 'blue' });
    });

    it('dims a filled icon while pressed', async () => {
      await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" testOnly_pressed />,
      );

      expect(iconProps()).toMatchObject({
        opacity: 0.7,
        color: light.accent,
        backgroundColor: light.neutral,
      });
    });

    it('keeps custom colours on a pressed filled icon', async () => {
      await renderWithTheme(
        <BlinkIconButton
          accessibilityLabel="Info"
          name="info"
          size="medium"
          color="red"
          backgroundColor="blue"
          testOnly_pressed
        />,
      );

      expect(iconProps()).toMatchObject({
        opacity: 0.7,
        color: 'red',
        backgroundColor: 'blue',
      });
    });

    it('dims a disabled filled icon and disables the pressable', async () => {
      await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" disabled />,
      );

      expect(iconProps()).toMatchObject({
        opacity: 0.7,
        color: light.accent,
        backgroundColor: light.neutral,
      });
      expect(pressableProps().disabled).toBe(true);
    });

    it('keeps custom colours on a disabled filled icon', async () => {
      await renderWithTheme(
        <BlinkIconButton
          accessibilityLabel="Info"
          name="info"
          size="medium"
          color="red"
          backgroundColor="blue"
          disabled
        />,
      );

      expect(iconProps()).toMatchObject({ color: 'red', backgroundColor: 'blue' });
    });

    it('shows an icon-only button without a background', async () => {
      await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" iconOnly />,
      );

      expect(iconProps()).toMatchObject({
        color: light.accent,
        backgroundColor: light.transparent,
      });
      expect(iconProps().opacity).toBeUndefined();
    });

    it('uses a custom colour on an icon-only button', async () => {
      await renderWithTheme(
        <BlinkIconButton
          accessibilityLabel="Info"
          name="info"
          size="medium"
          iconOnly
          color="red"
        />,
      );

      expect(iconProps().color).toBe('red');
    });

    it('shows a background on a pressed icon-only button', async () => {
      await renderWithTheme(
        <BlinkIconButton
          accessibilityLabel="Info"
          name="info"
          size="medium"
          iconOnly
          testOnly_pressed
        />,
      );

      expect(iconProps()).toMatchObject({
        opacity: 0.7,
        color: light.accent,
        backgroundColor: light.neutral,
      });
    });

    it('uses custom colours on a pressed icon-only button', async () => {
      await renderWithTheme(
        <BlinkIconButton
          accessibilityLabel="Info"
          name="info"
          size="medium"
          iconOnly
          color="red"
          backgroundColor="blue"
          testOnly_pressed
        />,
      );

      expect(iconProps()).toMatchObject({ color: 'red', backgroundColor: 'blue' });
    });

    it('dims a disabled icon-only button without a background', async () => {
      await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" iconOnly disabled />,
      );

      expect(iconProps()).toMatchObject({
        opacity: 0.7,
        color: light.accent,
        backgroundColor: light.transparent,
      });
    });

    it('uses a custom colour on a disabled icon-only button', async () => {
      await renderWithTheme(
        <BlinkIconButton
          accessibilityLabel="Info"
          name="info"
          size="medium"
          iconOnly
          disabled
          color="red"
        />,
      );

      expect(iconProps().color).toBe('red');
    });

    it('passes the icon weight through', async () => {
      await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" weight="bold" />,
      );

      expect(iconProps().weight).toBe('bold');
    });
  });

  describe('loading', () => {
    it('replaces the icon with a spinner and disables the button', async () => {
      const view = await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" color="red" loading />,
      );

      expect(mockIconProps).not.toHaveBeenCalled();
      const spinner = theOnlySpinner(view);
      expect(spinner.props).toMatchObject({ size: 24, color: 'red' });
      expect(pressableProps().disabled).toBe(true);
      expect(StyleSheet.flatten(spinner.parent?.props.style)).toEqual({
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: light.neutral,
        opacity: 0.7,
        alignItems: 'center',
        justifyContent: 'center',
      });
    });

    it('uses the custom background behind the spinner', async () => {
      const view = await renderWithTheme(
        <BlinkIconButton
          accessibilityLabel="Info"
          name="info"
          size="medium"
          backgroundColor="blue"
          loading
        />,
      );

      const spinner = theOnlySpinner(view);
      expect(StyleSheet.flatten(spinner.parent?.props.style).backgroundColor).toBe('blue');
    });

    it('keeps the spinner background transparent for icon-only buttons', async () => {
      const view = await renderWithTheme(
        <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" iconOnly loading />,
      );

      const spinner = theOnlySpinner(view);
      expect(StyleSheet.flatten(spinner.parent?.props.style).backgroundColor).toBe(
        light.transparent,
      );
      expect(spinner.props.color).toBe(light.accent);
    });
  });

  it('forwards press handlers', async () => {
    const onPress = jest.fn();
    const view = await renderWithTheme(
      <BlinkIconButton accessibilityLabel="Info" name="info" size="medium" onPress={onPress} />,
    );

    await fireEvent.press(view.getByTestId('info'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire press handlers while loading', async () => {
    const onPress = jest.fn();
    const view = await renderWithTheme(
      <BlinkIconButton
        accessibilityLabel="Info"
        name="info"
        size="medium"
        onPress={onPress}
        loading
      />,
    );

    await fireEvent.press(view.getByTestId('info'));

    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('BlinkEditButton', () => {
  type StyleFn = (state: { pressed: boolean }) => object;

  it('renders a pencil icon and forwards press handlers', async () => {
    const onPress = jest.fn();
    const view = await renderWithTheme(<BlinkEditButton onPress={onPress} testID="edit" />);

    expect(iconProps()).toMatchObject({
      name: 'pencil',
      size: 20,
      color: light.accent,
      opacity: 1,
    });
    expect(pressableProps().hitSlop).toBe(16);

    await fireEvent.press(view.getByTestId('edit'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('darkens the background and dims the icon while pressed', async () => {
    await renderWithTheme(<BlinkEditButton testOnly_pressed />);

    expect(iconProps().opacity).toBe(0.7);
    const style = pressableProps().style as StyleFn;
    expect(style({ pressed: true })).toEqual({
      width: 32,
      height: 32,
      borderRadius: 8,
      opacity: 1,
      backgroundColor: light.neutral,
      alignItems: 'center',
      justifyContent: 'center',
    });
    expect(style({ pressed: false })).toMatchObject({ backgroundColor: light.surfaceInteractive });
  });

  it('dims and disables the button when disabled', async () => {
    const onPress = jest.fn();
    const view = await renderWithTheme(
      <BlinkEditButton disabled onPress={onPress} testID="edit" />,
    );

    const style = pressableProps().style as StyleFn;
    expect(style({ pressed: false })).toMatchObject({ opacity: 0.7 });
    expect(pressableProps().disabled).toBe(true);

    await fireEvent.press(view.getByTestId('edit'));
    expect(onPress).not.toHaveBeenCalled();
  });
});

import {
  BlinkTertiaryButton,
  type BlinkTertiaryButtonProps,
} from '@app/components/atomic/blink-tertiary-button';
import { light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text, type TextStyle } from 'react-native';

const renderButton = async (props: Partial<BlinkTertiaryButtonProps> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <BlinkTertiaryButton title="Copy" {...props} />
    </ThemeProvider>,
  );

const titleStyle = () => StyleSheet.flatten(screen.getByText('Copy').props.style) as TextStyle;

// The pressable's style is a function of its pressed state, which never reaches the
// host view, so the real Pressable is wrapped to record the props it is handed.
const mockPressableProps = jest.fn();
jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => {
  const ReactActual = jest.requireActual('react');
  const ActualPressable = jest.requireActual(
    'react-native/Libraries/Components/Pressable/Pressable',
  ).default;
  const Pressable = ReactActual.forwardRef((props: object, ref: unknown) => {
    mockPressableProps(props);
    return ReactActual.createElement(ActualPressable, { ...props, ref });
  });
  return { __esModule: true, default: Pressable };
});

const pressable = () => ({ props: mockPressableProps.mock.lastCall?.[0] });

const pressableStyle = (pressed: boolean) => pressable().props.style({ pressed });

const padded = { paddingHorizontal: 16, paddingVertical: 4, borderRadius: 50 };
const unpadded = { paddingHorizontal: 0, paddingVertical: 0, borderRadius: 50 };

describe('BlinkTertiaryButton', () => {
  beforeEach(() => mockPressableProps.mockClear());

  it('renders the title and calls onPress', async () => {
    const onPress = jest.fn();
    await renderButton({ onPress });

    await fireEvent.press(screen.getByText('Copy'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not call onPress when disabled', async () => {
    const onPress = jest.fn();
    await renderButton({ onPress, disabled: true });

    await fireEvent.press(screen.getByText('Copy'));
    expect(onPress).not.toHaveBeenCalled();
    expect(pressable().props.disabled).toBe(true);
  });

  describe('filled (default)', () => {
    it('draws white text in the bold face on the primary colour, pressed or not', async () => {
      const containerStyle = { margin: 2 };
      await renderButton({ containerStyle });

      expect(titleStyle()).toMatchObject({
        color: light.backgroundDefault,
        fontFamily: fonts.bold,
        opacity: 1,
        fontSize: 14,
        lineHeight: 20,
        textAlign: 'center',
      });
      expect(pressableStyle(false)).toEqual([
        { backgroundColor: light.accent },
        containerStyle,
        padded,
      ]);
      expect(pressableStyle(true)).toEqual([
        { backgroundColor: light.accent },
        containerStyle,
        padded,
      ]);
    });

    it('dims the title when disabled', async () => {
      await renderButton({ disabled: true });

      expect(titleStyle().opacity).toBe(0.7);
    });
  });

  describe('outline', () => {
    it('draws black text on a transparent, bordered background', async () => {
      await renderButton({ outline: true });

      expect(titleStyle().color).toBe(light.textOnBackground);
      expect(pressableStyle(false)).toEqual([
        {
          opacity: 1,
          backgroundColor: light.transparent,
          borderColor: light.accent,
          borderWidth: 1.5,
        },
        undefined,
        padded,
      ]);
    });

    it('fills with the primary colour while pressed', async () => {
      await renderButton({ outline: true });

      expect(pressableStyle(true)[0]).toEqual({
        borderColor: light.accent,
        backgroundColor: light.accent,
        borderWidth: 1.5,
      });
    });

    it('dims the outline when disabled', async () => {
      await renderButton({ outline: true, disabled: true });

      expect(pressableStyle(false)[0].opacity).toBe(0.7);
    });
  });

  describe('clear', () => {
    it('draws primary text in the bold face on a transparent, unpadded background', async () => {
      await renderButton({ clear: true });

      expect(titleStyle()).toMatchObject({ color: light.accent, fontFamily: fonts.bold });
      expect(pressableStyle(false)).toEqual([
        { backgroundColor: light.transparent },
        undefined,
        unpadded,
      ]);
    });

    it('fades while pressed', async () => {
      await renderButton({ clear: true });

      expect(pressableStyle(true)[0]).toEqual({ opacity: 0.7 });
    });
  });

  it('lets outline win the pressed style and clear win the text colour when both are set', async () => {
    await renderButton({ outline: true, clear: true });

    expect(titleStyle().color).toBe(light.accent);
    expect(pressableStyle(true)[0]).toEqual({
      borderColor: light.accent,
      backgroundColor: light.accent,
      borderWidth: 1.5,
    });
    expect(pressableStyle(false)[0].borderWidth).toBe(1.5);
  });

  describe('unfilled (Figma Filled=false)', () => {
    it('is a grey5 pill with no border and a primary label', async () => {
      await renderButton({ unfilled: true });

      expect(pressableStyle(false)[0]).toEqual({
        opacity: 1,
        backgroundColor: light.surfaceInteractive,
      });
      expect(titleStyle().color).toBe(light.accent);
    });

    it('turns grey6 while pressed', async () => {
      await renderButton({ unfilled: true });

      expect(pressableStyle(true)[0]).toEqual({ backgroundColor: light.surfacePressed });
    });

    it('dims when disabled', async () => {
      await renderButton({ unfilled: true, disabled: true });

      expect(pressableStyle(false)[0]).toMatchObject({ opacity: 0.7 });
    });
  });

  it('renders an icon after the title when given one', async () => {
    await renderButton({ icon: <Text>icon</Text> });

    expect(screen.getByText('icon')).toBeTruthy();
  });

  it('renders no icon without one', async () => {
    await renderButton();

    expect(screen.queryByText('icon')).toBeNull();
  });
});

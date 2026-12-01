import { Circle, type CircleRef, getcBackValue } from '@app/components/circle/circle';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { createRef } from 'react';
import { StyleSheet, Text } from 'react-native';

const mockReset = jest.fn();
let mockCountUpValue: number | string = 0;

jest.mock('use-count-up', () => ({
  useCountUp: jest.fn(() => ({ value: mockCountUpValue, reset: mockReset })),
}));

const { useCountUp } = jest.requireMock<{ useCountUp: jest.Mock }>('use-count-up');

type CircleProps = React.ComponentProps<typeof Circle>;

const baseProps: CircleProps = {
  heading: 'Inner circle',
  value: 7,
  description: 'people you welcomed',
  subtitle: 'Top 10%',
};

const renderCircle = (props: Partial<CircleProps> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <Circle {...baseProps} {...props} />
    </ThemeProvider>,
  );

const flat = (style: unknown) => StyleSheet.flatten(style as object) as Record<string, unknown>;

describe('getcBackValue', () => {
  it('returns 0 when the value or either bound is missing', () => {
    expect(getcBackValue()).toBe(0);
    expect(getcBackValue(5)).toBe(0);
    expect(getcBackValue(5, 0)).toBe(0);
    expect(getcBackValue(undefined, 0, 10)).toBe(0);
  });

  it('maps a value inside the range through the easing curve onto the pixel range', () => {
    // xNorm 0.5, ease (0.5)^4 + 1 = 1.0625, mapped 5.3125 → 50 + 0.53125 * 950
    expect(getcBackValue(5, 0, 10)).toBeCloseTo(554.6875);
  });

  it('maps the bounds of a zero-based range onto the smallest and largest size', () => {
    expect(getcBackValue(0, 0, 10)).toBe(50);
    expect(getcBackValue(10, 0, 10)).toBe(1000);
  });

  it('clamps values below the minimum to the smallest size', () => {
    expect(getcBackValue(-3, 0, 10)).toBe(50);
  });

  it('clamps values above the maximum to the largest size', () => {
    expect(getcBackValue(42, 0, 10)).toBe(1000);
  });

  it('honours custom pixel bounds', () => {
    expect(getcBackValue(0, 0, 10, 10, 20)).toBe(10);
    expect(getcBackValue(99, 0, 10, 10, 20)).toBe(20);
  });

  it('maps the minimum of a non-zero range to the largest size', () => {
    // Looks off: the minimum maps to the largest size because easeOut is multiplied by the raw value.
    expect(getcBackValue(10, 10, 20)).toBe(1000);
  });
});

describe('Circle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCountUpValue = 7;
  });

  it('renders the heading, the counted value, the description and the subtitle', () => {
    const { getByText, getByTestId } = renderCircle();

    expect(getByText('Inner circle')).toBeTruthy();
    expect(getByTestId('Inner circle-value').props.children).toBe(7);
    expect(getByTestId('Inner circle-value').props.accessibilityLabel).toBe('Inner circle-value');
    expect(getByText('people you welcomed')).toBeTruthy();
    expect(getByText('Top 10%')).toBeTruthy();
  });

  it('counts up to the value with no duration by default', () => {
    renderCircle();

    expect(useCountUp).toHaveBeenCalledWith({ isCounting: true, end: 7, duration: 0 });
  });

  it('uses no duration when the range is not given, whatever countUpDuration says', () => {
    renderCircle({ countUpDuration: 4 });

    expect(useCountUp).toHaveBeenCalledWith({ isCounting: true, end: 7, duration: 0 });
  });

  it('eases the count-up duration between half and the full countUpDuration', () => {
    renderCircle({ countUpDuration: 2, minValue: 0, maxValue: 10 });

    // getcBackValue(2, 0, 10, 1, 2): xNorm 0.2, mapped 2 * 1.4096 → 1 + 0.28192
    const { duration } = useCountUp.mock.calls[0][0] as { duration: number };
    expect(duration).toBeCloseTo(1.28192);
  });

  it('renders no bubble unless asked to', () => {
    const { toJSON } = renderCircle({ minValue: 0, maxValue: 10 });

    expect(JSON.stringify(toJSON())).not.toContain('rgba(0, 0, 0, 0.12)');
  });

  it('sizes the bubble from the counted value and centres it on the number', () => {
    mockCountUpValue = '5';
    const { toJSON } = renderCircle({ bubble: true, minValue: 0, maxValue: 10 });

    const tree = JSON.stringify(toJSON());
    const size = getcBackValue(5, 0, 10);
    expect(tree).toContain(`"height":${size}`);
    expect(tree).toContain(`"width":${size}`);
    expect(tree).toContain(`"borderRadius":${size / 2}`);
    expect(tree).toContain(`"marginLeft":${-size / 2}`);
    expect(tree).toContain(`"marginTop":${-size / 2}`);
    expect(tree).toContain(`"backgroundColor":"rgba(0, 0, 0, 0.12)"`);
  });

  it('renders a zero-sized bubble when no range is given', () => {
    const { toJSON } = renderCircle({ bubble: true });

    const tree = JSON.stringify(toJSON());
    expect(tree).toContain(`"height":0,"width":0,"borderRadius":0`);
  });

  it('draws the subtitle on black by default and on green when subtitleGreen is set', () => {
    const { getByText, unmount } = renderCircle();
    expect(flat(getByText('Top 10%').props.style).backgroundColor).toBe('#000000');
    unmount();

    const green = renderCircle({ subtitleGreen: true });
    expect(flat(green.getByText('Top 10%').props.style).backgroundColor).toBe('#00A700');
  });

  it('omits the subtitle when it is empty', () => {
    const { queryByText, toJSON } = renderCircle({ subtitle: '' });

    expect(queryByText('Top 10%')).toBeNull();
    expect(JSON.stringify(toJSON())).not.toContain('borderRadius":10');
  });

  it('renders the extra subtitle line only when given', () => {
    const { queryByText, rerender } = renderCircle();
    expect(queryByText('Keep inviting')).toBeNull();

    rerender(
      <ThemeProvider theme={theme}>
        <Circle {...baseProps} extraSubtitleLine="Keep inviting" />
      </ThemeProvider>,
    );

    expect(queryByText('Keep inviting')).toBeTruthy();
  });

  it('renders no help button without a help modal', () => {
    const { queryByTestId } = renderCircle({ helpBtnModalEnable: jest.fn() });

    expect(queryByTestId('icon-question')).toBeNull();
  });

  it('renders the help modal and a question button that opens it', () => {
    const helpBtnModalEnable = jest.fn();
    const { getByText, getByTestId } = renderCircle({
      helpBtnModal: <Text>Help modal</Text>,
      helpBtnModalEnable,
    });

    expect(getByText('Help modal')).toBeTruthy();

    fireEvent.press(getByTestId('icon-question'));

    expect(helpBtnModalEnable).toHaveBeenCalledTimes(1);
  });

  it('exposes the count-up reset through its ref', () => {
    const ref = createRef<CircleRef>();
    render(
      <ThemeProvider theme={theme}>
        <Circle {...baseProps} ref={ref} />
      </ThemeProvider>,
    );

    act(() => ref.current?.reset());

    expect(mockReset).toHaveBeenCalledTimes(1);
  });
});

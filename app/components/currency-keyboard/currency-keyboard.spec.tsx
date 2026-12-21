import {
  getDisabledKeys,
  Key,
  type NumberPadReducerState,
} from '@app/components/amount-input-screen/number-pad-reducer';
import { CurrencyKeyboard } from '@app/components/currency-keyboard/currency-keyboard';
import { haptics } from '@app/utils/haptics';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { useState } from 'react';
import { Text as ReactNativeText, View } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
  // Runs the real style factory so the styles the component asks for are real.
  makeStyles: (factory: (theme: { colors: Record<string, string> }) => object) => () =>
    factory({
      colors: { neutral: 'neutral', surfaceInteractive: 'surfaceInteractive', accent: 'accent' },
    }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { Accessibility: { deleteKey: () => 'Delete' } } }),
}));
jest.mock('@app/utils/haptics', () => ({ haptics: { tap: jest.fn() } }));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, ...props }: { name: string }) => (
    <View {...props} testID={`blink-icon-${name}`} />
  ),
}));

describe('CurrencyKeyboard', () => {
  const mockOnPress = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders all numeric keys from 0 to 9', async () => {
    const { getByText } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    expect(getByText('0')).toBeTruthy();
    expect(getByText('1')).toBeTruthy();
    expect(getByText('2')).toBeTruthy();
    expect(getByText('3')).toBeTruthy();
    expect(getByText('4')).toBeTruthy();
    expect(getByText('5')).toBeTruthy();
    expect(getByText('6')).toBeTruthy();
    expect(getByText('7')).toBeTruthy();
    expect(getByText('8')).toBeTruthy();
    expect(getByText('9')).toBeTruthy();
  });

  it('renders decimal key', async () => {
    const { getByText } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    expect(getByText('.')).toBeTruthy();
  });

  it('renders backspace icon', async () => {
    const { getByTestId } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    expect(getByTestId('blink-icon-back-space')).toBeTruthy();
  });

  it('calls onPress when numeric key is pressed', async () => {
    const { getByText } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    await fireEvent.press(getByText('5'));

    expect(mockOnPress).toHaveBeenCalledWith('5');
    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });

  it('calls onPress when decimal key is pressed', async () => {
    const { getByText } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    await fireEvent.press(getByText('.'));

    expect(mockOnPress).toHaveBeenCalledWith('.');
    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });

  it('calls onPress when backspace key is pressed', async () => {
    const { getByTestId } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    await fireEvent.press(getByTestId('Key ⌫'));

    expect(mockOnPress).toHaveBeenCalledWith('⌫');
    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });

  it('calls onPress multiple times when different keys are pressed', async () => {
    const { getByText } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    await fireEvent.press(getByText('1'));
    await fireEvent.press(getByText('2'));
    await fireEvent.press(getByText('3'));

    expect(mockOnPress).toHaveBeenCalledTimes(3);
    expect(mockOnPress).toHaveBeenNthCalledWith(1, '1');
    expect(mockOnPress).toHaveBeenNthCalledWith(2, '2');
    expect(mockOnPress).toHaveBeenNthCalledWith(3, '3');
  });

  it('does not call onPress for disabled keys', async () => {
    const disabled = new Set([Key.Decimal, Key.Backspace]);
    const { getByText, getByTestId } = await render(
      <CurrencyKeyboard onPress={mockOnPress} disabledKeys={disabled} />,
    );

    await fireEvent.press(getByText('.'));
    await fireEvent.press(getByTestId('Key ⌫'));

    expect(mockOnPress).not.toHaveBeenCalled();
  });

  it('still calls onPress for enabled keys when some keys are disabled', async () => {
    const disabled = new Set([Key.Decimal]);
    const { getByText } = await render(
      <CurrencyKeyboard onPress={mockOnPress} disabledKeys={disabled} />,
    );

    await fireEvent.press(getByText('5'));

    expect(mockOnPress).toHaveBeenCalledWith('5');
  });

  it('does not call onPress for any key when the whole keyboard is disabled', async () => {
    const { getByText, getByTestId } = await render(
      <CurrencyKeyboard onPress={mockOnPress} disabled />,
    );

    await fireEvent.press(getByText('5'));
    await fireEvent.press(getByText('.'));
    await fireEvent.press(getByTestId('Key ⌫'));

    expect(mockOnPress).not.toHaveBeenCalled();
  });

  it('buzzes on every accessibility click of the same accepted key', async () => {
    const onPress = jest.fn().mockReturnValue(true);
    const { getByText } = await render(<CurrencyKeyboard onPress={onPress} />);
    const key = getByText('1');

    await fireEvent(key, 'click');
    await fireEvent(key, 'click');

    expect(haptics.tap).toHaveBeenCalledTimes(2);
  });
});

/** Mirrors `useNumberPad`: the handler closes over the amount of the render it came from. */
const StatefulPad = ({ initial }: { initial: string }) => {
  const [amount, setAmount] = useState(initial);
  const onPress = (key: Key) => {
    if (key !== Key.Backspace || amount === '') return false;
    setAmount(amount.slice(0, -1));
    return true;
  };
  return (
    <>
      <ReactNativeText testID="amount">{amount}</ReactNativeText>
      <CurrencyKeyboard onPress={onPress} />
    </>
  );
};

describe('CurrencyKeyboard held backspace', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('deletes one more character on every repeat tick', async () => {
    const { getByTestId } = await render(<StatefulPad initial="123456" />);

    await fireEvent(getByTestId('Key ⌫'), 'pressIn');
    /** One act per tick: on a device each tick is its own task, with a render in between. */
    for (let tick = 0; tick < 3; tick += 1) {
      await act(() => {
        jest.advanceTimersByTime(300);
      });
    }

    expect(getByTestId('amount').props.children).toBe('123');
  });

  it('stops repeating once a tick is refused', async () => {
    const onPress = jest.fn().mockReturnValue(false);
    const { getByTestId } = await render(<CurrencyKeyboard onPress={onPress} />);

    await fireEvent(getByTestId('Key ⌫'), 'pressIn');
    await act(() => {
      jest.advanceTimersByTime(1500);
    });

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('stops repeating on release', async () => {
    const onPress = jest.fn().mockReturnValue(true);
    const { getByTestId } = await render(<CurrencyKeyboard onPress={onPress} />);

    await fireEvent(getByTestId('Key ⌫'), 'pressIn');
    await act(() => {
      jest.advanceTimersByTime(600);
    });
    await fireEvent(getByTestId('Key ⌫'), 'pressOut');
    await act(() => {
      jest.advanceTimersByTime(1500);
    });

    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it('buzzes once for a held backspace, including the release', async () => {
    const onPress = jest.fn().mockReturnValue(true);
    const { getByTestId } = await render(<CurrencyKeyboard onPress={onPress} />);
    const key = getByTestId('Key ⌫');

    await fireEvent(key, 'pressIn');
    await act(() => {
      jest.advanceTimersByTime(600);
    });
    await fireEvent(key, 'pressOut');
    await fireEvent(key, 'press');

    expect(haptics.tap).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it('does not delete again when a repeated hold is released', async () => {
    const { getByTestId } = await render(<StatefulPad initial="12345" />);
    const key = getByTestId('Key ⌫');

    await fireEvent(key, 'pressIn');
    for (let tick = 0; tick < 2; tick += 1) {
      await act(() => {
        jest.advanceTimersByTime(300);
      });
    }
    await fireEvent(key, 'pressOut');
    await fireEvent(key, 'press');

    expect(getByTestId('amount').props.children).toBe('123');
  });

  it('still deletes once when a short tap is released before a repeat', async () => {
    const onPress = jest.fn().mockReturnValue(true);
    const { getByTestId } = await render(<CurrencyKeyboard onPress={onPress} />);
    const key = getByTestId('Key ⌫');

    await fireEvent(key, 'pressIn');
    await fireEvent(key, 'pressOut');
    await fireEvent(key, 'press');

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('still deletes on the next accessibility click after a repeated hold', async () => {
    const onPress = jest.fn().mockReturnValue(true);
    const { getByTestId } = await render(<CurrencyKeyboard onPress={onPress} />);
    const key = getByTestId('Key ⌫');

    await fireEvent(key, 'pressIn');
    await act(() => {
      jest.advanceTimersByTime(600);
    });
    await fireEvent(key, 'pressOut');
    await fireEvent(key, 'press');
    await fireEvent(key, 'click');

    expect(onPress).toHaveBeenCalledTimes(3);
  });
});

describe('CurrencyKeyboard backspace hold', () => {
  /** Every press is accepted: a refused one would end the repeat. */
  const mockOnPress = jest.fn(() => true);

  beforeEach(() => {
    jest.useFakeTimers();
    mockOnPress.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('repeats backspace every 300ms while held and stops on release', async () => {
    const { getByTestId } = await render(<CurrencyKeyboard onPress={mockOnPress} />);
    const backspace = getByTestId('Key ⌫');

    await fireEvent(backspace, 'pressIn');
    await act(() => jest.advanceTimersByTime(299));
    expect(mockOnPress).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(601));
    expect(mockOnPress).toHaveBeenCalledTimes(3);
    expect(mockOnPress).toHaveBeenCalledWith(Key.Backspace);

    await fireEvent(backspace, 'pressOut');
    await act(() => jest.advanceTimersByTime(1000));
    expect(mockOnPress).toHaveBeenCalledTimes(3);
  });

  it('does not repeat a digit key while held', async () => {
    const { getByTestId } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    await fireEvent(getByTestId('Key 7'), 'pressIn');
    await act(() => jest.advanceTimersByTime(1000));
    await fireEvent(getByTestId('Key 7'), 'pressOut');

    expect(mockOnPress).not.toHaveBeenCalled();
  });

  it('stops repeating when the keyboard unmounts mid-hold', async () => {
    const { getByTestId, unmount } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

    await fireEvent(getByTestId('Key ⌫'), 'pressIn');
    await act(() => jest.advanceTimersByTime(300));
    expect(mockOnPress).toHaveBeenCalledTimes(1);

    await unmount();
    jest.advanceTimersByTime(1000);
    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });
});

/** The host view only carries the key drawn for the current press state, so the real
 *  Pressable is wrapped to record the render callback each key hands it. The registry instance
 *  is the one the component reads Pressable from (a namespace import would be an interop copy
 *  the spy cannot reach). */
type DrawFn = (state: { pressed: boolean }) => React.ReactElement<{ style: unknown[] }>;
const drawCallbacks = new Map<string, DrawFn>();
const reactNative = jest.requireActual<typeof import('react-native')>('react-native');
const RealPressable = reactNative.Pressable;
const RecordingPressable = ({ ref, ...props }: React.ComponentProps<typeof RealPressable>) => {
  if (props.testID && typeof props.children === 'function') {
    drawCallbacks.set(props.testID, props.children as DrawFn);
  }
  return <RealPressable ref={ref} {...props} />;
};

describe('CurrencyKeyboard key styles', () => {
  beforeEach(() => {
    drawCallbacks.clear();
    jest
      .spyOn(reactNative as unknown as { Pressable: unknown }, 'Pressable', 'get')
      .mockReturnValue(RecordingPressable);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const drawnStyleOf = (node: ReactTestInstance) => {
    const testID = node.props.testID as string;
    const draw = drawCallbacks.get(testID);
    if (!draw) throw new Error(`No pressable render callback recorded for ${testID}`);
    return (state: { pressed: boolean }) => draw(state).props.style;
  };

  it('dims disabled keys and highlights pressed ones', async () => {
    const { getByTestId } = await render(
      <CurrencyKeyboard onPress={jest.fn()} disabledKeys={new Set([Key[1]])} />,
    );
    const key = expect.objectContaining({ borderColor: 'neutral' });

    expect(drawnStyleOf(getByTestId('Key 1'))({ pressed: false })).toEqual([
      key,
      false,
      { opacity: 0.4 },
      false,
    ]);
    expect(drawnStyleOf(getByTestId('Key 2'))({ pressed: true })).toEqual([
      key,
      false,
      false,
      { backgroundColor: 'surfaceInteractive' },
    ]);
  });

  it('draws the backspace icon in the primary color', async () => {
    const { getByTestId } = await render(<CurrencyKeyboard onPress={jest.fn()} />);

    expect(getByTestId('blink-icon-back-space').props.color).toBe('accent');
  });
});

describe('getDisabledKeys', () => {
  const makeState = (overrides: {
    currency?: string;
    numberOfDecimalsAllowed?: number;
    majorAmount?: string;
    minorAmount?: string;
    hasDecimal?: boolean;
  }): NumberPadReducerState => ({
    currency: (overrides.currency ?? 'BTC') as NumberPadReducerState['currency'],
    numberOfDecimalsAllowed: overrides.numberOfDecimalsAllowed ?? 0,
    numberPadNumber: {
      majorAmount: overrides.majorAmount ?? '',
      minorAmount: overrides.minorAmount ?? '',
      hasDecimal: overrides.hasDecimal ?? false,
    },
  });

  describe('BTC wallet (no decimals)', () => {
    it('disables backspace and decimal when there is no amount', () => {
      const disabled = getDisabledKeys(makeState({ currency: 'BTC' }));

      expect(disabled.has(Key.Backspace)).toBe(true);
      expect(disabled.has(Key.Decimal)).toBe(true);
    });

    it('enables backspace when there is an amount', () => {
      const disabled = getDisabledKeys(makeState({ currency: 'BTC', majorAmount: '100' }));

      expect(disabled.has(Key.Backspace)).toBe(false);
    });

    it('keeps decimal disabled even with an amount', () => {
      const disabled = getDisabledKeys(makeState({ currency: 'BTC', majorAmount: '999' }));

      expect(disabled.has(Key.Decimal)).toBe(true);
    });

    it('never disables number keys', () => {
      const disabled = getDisabledKeys(makeState({ currency: 'BTC' }));

      expect(disabled.has(Key[0])).toBe(false);
      expect(disabled.has(Key[1])).toBe(false);
      expect(disabled.has(Key[5])).toBe(false);
      expect(disabled.has(Key[9])).toBe(false);
    });
  });

  describe('USD wallet (2 decimals)', () => {
    it('disables backspace when there is no amount', () => {
      const disabled = getDisabledKeys(makeState({ currency: 'USD', numberOfDecimalsAllowed: 2 }));

      expect(disabled.has(Key.Backspace)).toBe(true);
    });

    it('enables decimal when there is no amount', () => {
      const disabled = getDisabledKeys(makeState({ currency: 'USD', numberOfDecimalsAllowed: 2 }));

      expect(disabled.has(Key.Decimal)).toBe(false);
    });

    it('enables both backspace and decimal when there is an amount without decimal', () => {
      const disabled = getDisabledKeys(
        makeState({ currency: 'USD', numberOfDecimalsAllowed: 2, majorAmount: '5' }),
      );

      expect(disabled.has(Key.Backspace)).toBe(false);
      expect(disabled.has(Key.Decimal)).toBe(false);
    });

    it('disables decimal when decimal is already in use', () => {
      const disabled = getDisabledKeys(
        makeState({
          currency: 'USD',
          numberOfDecimalsAllowed: 2,
          majorAmount: '5',
          hasDecimal: true,
        }),
      );

      expect(disabled.has(Key.Decimal)).toBe(true);
      expect(disabled.has(Key.Backspace)).toBe(false);
    });

    it('disables decimal when minor amount is filled', () => {
      const disabled = getDisabledKeys(
        makeState({
          currency: 'USD',
          numberOfDecimalsAllowed: 2,
          majorAmount: '10',
          minorAmount: '50',
          hasDecimal: true,
        }),
      );

      expect(disabled.has(Key.Decimal)).toBe(true);
      expect(disabled.has(Key.Backspace)).toBe(false);
    });

    it('never disables number keys', () => {
      const disabled = getDisabledKeys(makeState({ currency: 'USD', numberOfDecimalsAllowed: 2 }));

      expect(disabled.has(Key[0])).toBe(false);
      expect(disabled.has(Key[3])).toBe(false);
      expect(disabled.has(Key[7])).toBe(false);
    });
  });

  describe('display currency with decimals', () => {
    it('disables backspace when empty and enables decimal', () => {
      const disabled = getDisabledKeys(
        makeState({ currency: 'DisplayCurrency', numberOfDecimalsAllowed: 2 }),
      );

      expect(disabled.has(Key.Backspace)).toBe(true);
      expect(disabled.has(Key.Decimal)).toBe(false);
    });

    it('enables backspace when only decimal has been typed', () => {
      const disabled = getDisabledKeys(
        makeState({
          currency: 'DisplayCurrency',
          numberOfDecimalsAllowed: 2,
          hasDecimal: true,
        }),
      );

      expect(disabled.has(Key.Backspace)).toBe(false);
    });

    it('disables decimal when already in use', () => {
      const disabled = getDisabledKeys(
        makeState({
          currency: 'DisplayCurrency',
          numberOfDecimalsAllowed: 2,
          majorAmount: '0',
          hasDecimal: true,
        }),
      );

      expect(disabled.has(Key.Decimal)).toBe(true);
      expect(disabled.has(Key.Backspace)).toBe(false);
    });
  });

  describe('screen reader', () => {
    const mockOnPress = jest.fn();

    it('reads every key as a button named for what it types', async () => {
      const { getByLabelText, queryByLabelText } = await render(
        <CurrencyKeyboard onPress={mockOnPress} />,
      );

      ['0', '1', '5', '9', '.'].forEach((label) => {
        expect(getByLabelText(label).props.accessibilityRole).toBe('button');
      });
      expect(queryByLabelText('Key 1')).toBeNull();
    });

    it('names the backspace key, which shows only an icon', async () => {
      const { getByLabelText } = await render(<CurrencyKeyboard onPress={mockOnPress} />);

      await fireEvent.press(getByLabelText('Delete'));

      expect(mockOnPress).toHaveBeenCalledWith(Key.Backspace);
    });

    it('reports a refused key as disabled', async () => {
      const { getByLabelText } = await render(
        <CurrencyKeyboard onPress={mockOnPress} disabledKeys={new Set([Key.Decimal])} />,
      );

      expect(getByLabelText('.').props.accessibilityState).toEqual({ disabled: true });
      expect(getByLabelText('1').props.accessibilityState).toEqual({ disabled: false });
    });
  });
});

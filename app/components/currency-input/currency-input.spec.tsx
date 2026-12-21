import { CurrencyInput } from '@app/components/currency-input/currency-input';
import type { InputRef } from '@app/types/themed-input.types';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import type { Text as ReactNativeText } from 'react-native';

const mockInputProps = jest.fn();

/** The tap overlay is the only touchable the component renders: a TouchableOpacity, whose host
 *  output is an accessible View with a click handler. */
const getOverlay = () => {
  const touchables = screen.container.queryAll(
    (node) =>
      node.type === 'View' &&
      node.props.accessible === true &&
      typeof node.props.onClick === 'function',
  );
  expect(touchables).toHaveLength(1);
  return touchables[0];
};

jest.mock('@rn-vui/themed', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text: ReactNativeText } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Text: (() => {
      const MockText = (props: React.ComponentProps<typeof ReactNativeText>) => (
        <ReactNativeText {...props} />
      );

      MockText.displayName = 'MockText';

      return MockText;
    })(),
    Input: (() => {
      const MockInput = React.forwardRef(
        (
          {
            value,
            placeholder,
            onFocus: _onFocus,
            testID,
            ...rest
          }: {
            value: string;
            placeholder: string;
            onFocus?: () => void;
            testID?: string;
          },
          _ref: React.Ref<InputRef>,
        ) => {
          mockInputProps({ value, placeholder, testID, ...rest });
          return <ReactNativeText testID={testID}>{value || placeholder}</ReactNativeText>;
        },
      );

      MockInput.displayName = 'MockInput';

      return MockInput;
    })(),
    useTheme: () => ({
      theme: {
        colors: {
          textMuted: 'textMuted',
          surfaceInteractive: 'surfaceInteractive',
          textSecondary: 'textSecondary',
        },
      },
    }),
    // Runs the real style factory so the styles the component asks for are real.
    makeStyles: (factory: (theme: { colors: Record<string, string> }) => object) => () =>
      factory({ colors: { grey1: 'grey1', grey5: 'grey5', black: 'black' } }),
  };
});

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      Accessibility: { amountIn: ({ currency }: { currency: string }) => `Amount in ${currency}` },
    },
  }),
}));

describe('CurrencyInput', () => {
  const mockOnChangeText = jest.fn();
  const inputRef = React.createRef<InputRef>();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders with value and currency', async () => {
    const { getByText } = await render(
      <CurrencyInput
        value="100"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={inputRef}
      />,
    );

    expect(getByText('100')).toBeTruthy();
    expect(getByText('USD')).toBeTruthy();
  });

  it('renders placeholder when value is empty', async () => {
    const { getByText } = await render(
      <CurrencyInput
        value=""
        placeholder="Enter amount"
        currency="BTC"
        onChangeText={mockOnChangeText}
        inputRef={inputRef}
      />,
    );

    expect(getByText('Enter amount')).toBeTruthy();
    expect(getByText('BTC')).toBeTruthy();
  });

  it('displays currency badge', async () => {
    const { getByText } = await render(
      <CurrencyInput
        value="50"
        currency="EUR"
        onChangeText={mockOnChangeText}
        inputRef={inputRef}
      />,
    );

    expect(getByText('EUR')).toBeTruthy();
  });

  it('renders with testId prop', async () => {
    const { getByTestId } = await render(
      <CurrencyInput
        value="100"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={inputRef}
        testId="currency-input-test"
      />,
    );

    expect(getByTestId('currency-input-test')).toBeTruthy();
  });

  it('renders without testId when not provided', async () => {
    const result = await render(
      <CurrencyInput
        value="100"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={inputRef}
      />,
    );

    expect(result.queryByTestId('currency-input-test')).toBeNull();
    expect(mockInputProps).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ accessibilityLabel: expect.anything() }),
    );
  });

  it('keeps the caret at the end of the value', async () => {
    await render(
      <CurrencyInput
        value="1234"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={inputRef}
      />,
    );

    expect(mockInputProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selection: { start: 4, end: 4 },
        showSoftInputOnFocus: false,
        pointerEvents: 'none',
        onChangeText: mockOnChangeText,
      }),
    );
  });

  it('puts the caret at the start when there is no value', async () => {
    await render(<CurrencyInput currency="USD" onChangeText={mockOnChangeText} />);

    expect(mockInputProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ selection: { start: 0, end: 0 } }),
    );
  });

  it('focuses the input on mount when isFocused is set', async () => {
    const focus = jest.fn();
    const focusRef = { current: { focus } as unknown as InputRef };

    await render(
      <CurrencyInput
        value="1"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={focusRef}
        isFocused
      />,
    );

    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('does not focus the input on mount when isFocused is not set', async () => {
    const focus = jest.fn();
    const focusRef = { current: { focus } as unknown as InputRef };

    await render(
      <CurrencyInput
        value="1"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={focusRef}
      />,
    );

    expect(focus).not.toHaveBeenCalled();
  });

  it('focuses the input when the overlay is tapped', async () => {
    const focus = jest.fn();
    const focusRef = { current: { focus } as unknown as InputRef };
    await render(
      <CurrencyInput
        value="1"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={focusRef}
      />,
    );

    await fireEvent.press(getOverlay());

    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('tolerates a tap on the overlay without an input ref, or with an empty one', async () => {
    const { rerender } = await render(
      <CurrencyInput value="1" currency="USD" onChangeText={mockOnChangeText} isFocused />,
    );
    await expect(fireEvent.press(getOverlay())).resolves.toBeUndefined();

    await rerender(
      <CurrencyInput
        value="1"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={{ current: null }}
      />,
    );
    await expect(fireEvent.press(getOverlay())).resolves.toBeUndefined();
  });

  it('exposes the input ref through its own ref', async () => {
    const input = { focus: jest.fn() } as unknown as InputRef;
    const ref = React.createRef<InputRef>();

    await render(
      <CurrencyInput
        ref={ref}
        value="1"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={{ current: input }}
      />,
    );

    expect(ref.current).toBe(input);
  });

  it('is named CurrencyInput for debugging', () => {
    expect(CurrencyInput.displayName).toBe('CurrencyInput');
  });
});

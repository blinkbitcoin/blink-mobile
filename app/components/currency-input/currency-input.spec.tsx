import { CurrencyInput } from '@app/components/currency-input/currency-input';
import type { InputRef } from '@app/types/themed-input.types';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { type Text as ReactNativeText, TouchableOpacity } from 'react-native';

const mockInputProps = jest.fn();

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
          grey2: 'grey2',
          grey5: 'grey5',
          grey1: 'grey1',
        },
      },
    }),
    // Runs the real style factory so the styles the component asks for are real.
    makeStyles: (factory: (theme: { colors: Record<string, string> }) => object) => () =>
      factory({ colors: { grey1: 'grey1', grey5: 'grey5', black: 'black' } }),
  };
});

describe('CurrencyInput', () => {
  const mockOnChangeText = jest.fn();
  const inputRef = React.createRef<InputRef>();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders with value and currency', () => {
    const { getByText } = render(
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

  it('renders placeholder when value is empty', () => {
    const { getByText } = render(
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

  it('displays currency badge', () => {
    const { getByText } = render(
      <CurrencyInput
        value="50"
        currency="EUR"
        onChangeText={mockOnChangeText}
        inputRef={inputRef}
      />,
    );

    expect(getByText('EUR')).toBeTruthy();
  });

  it('renders with testId prop', () => {
    const { getByTestId } = render(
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

  it('renders without testId when not provided', () => {
    const result = render(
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

  it('keeps the caret at the end of the value', () => {
    render(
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

  it('puts the caret at the start when there is no value', () => {
    render(<CurrencyInput currency="USD" onChangeText={mockOnChangeText} />);

    expect(mockInputProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ selection: { start: 0, end: 0 } }),
    );
  });

  it('focuses the input on mount when isFocused is set', () => {
    const focus = jest.fn();
    const focusRef = { current: { focus } as unknown as InputRef };

    render(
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

  it('does not focus the input on mount when isFocused is not set', () => {
    const focus = jest.fn();
    const focusRef = { current: { focus } as unknown as InputRef };

    render(
      <CurrencyInput
        value="1"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={focusRef}
      />,
    );

    expect(focus).not.toHaveBeenCalled();
  });

  it('focuses the input when the overlay is tapped', () => {
    const focus = jest.fn();
    const focusRef = { current: { focus } as unknown as InputRef };
    render(
      <CurrencyInput
        value="1"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={focusRef}
      />,
    );

    fireEvent.press(screen.UNSAFE_getByType(TouchableOpacity));

    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('tolerates a tap on the overlay without an input ref, or with an empty one', () => {
    const { rerender } = render(
      <CurrencyInput value="1" currency="USD" onChangeText={mockOnChangeText} isFocused />,
    );
    expect(() => fireEvent.press(screen.UNSAFE_getByType(TouchableOpacity))).not.toThrow();

    rerender(
      <CurrencyInput
        value="1"
        currency="USD"
        onChangeText={mockOnChangeText}
        inputRef={{ current: null }}
      />,
    );
    expect(() => fireEvent.press(screen.UNSAFE_getByType(TouchableOpacity))).not.toThrow();
  });

  it('exposes the input ref through its own ref', () => {
    const input = { focus: jest.fn() } as unknown as InputRef;
    const ref = React.createRef<InputRef>();

    render(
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

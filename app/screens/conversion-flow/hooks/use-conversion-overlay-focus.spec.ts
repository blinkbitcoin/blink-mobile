import { ConvertInputType } from '@app/components/transfer-amount-input';
import { WalletCurrency } from '@app/graphql/generated';
import { useConversionOverlayFocus } from '@app/screens/conversion-flow/hooks/use-conversion-overlay-focus';
import { DisplayCurrency } from '@app/types/amounts';
import { act, renderHook } from '@testing-library/react-native';

describe('useConversionOverlayFocus', () => {
  const mockSetLockFormattingInputId = jest.fn();
  const mockSetIsTyping = jest.fn();
  const mockSetFocusedInputValues = jest.fn();
  const mockRenderValue = jest.fn();
  const mockFromInputFocus = jest.fn();
  const mockFromInputSetNativeProps = jest.fn();
  const mockToInputFocus = jest.fn();
  const mockToInputSetNativeProps = jest.fn();

  const fromInputRef = {
    current: {
      focus: mockFromInputFocus,
      setNativeProps: mockFromInputSetNativeProps,
    },
  };

  const toInputRef = {
    current: {
      focus: mockToInputFocus,
      setNativeProps: mockToInputSetNativeProps,
    },
  };

  const defaultInputValues = {
    formattedAmount: '',
    fromInput: {
      id: ConvertInputType.FROM,
      currency: WalletCurrency.Btc,
      formattedAmount: '',
      isFocused: false,
      amount: { amount: 0, currency: WalletCurrency.Btc, currencyCode: 'SAT' },
    },
    toInput: {
      id: ConvertInputType.TO,
      currency: WalletCurrency.Usd,
      formattedAmount: '',
      isFocused: false,
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    },
    currencyInput: {
      id: ConvertInputType.CURRENCY,
      currency: DisplayCurrency,
      formattedAmount: '',
      isFocused: false,
      amount: { amount: 0, currency: DisplayCurrency, currencyCode: 'USD' },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRenderValue.mockReturnValue('100');
  });

  it('does not focus input when uiLocked is true', async () => {
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: true,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.FROM);
    });

    expect(mockFromInputFocus).not.toHaveBeenCalled();
    expect(mockSetIsTyping).not.toHaveBeenCalled();
  });

  it('focuses FROM input when handleInputPress is called with FROM', async () => {
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.FROM);
    });

    expect(mockFromInputFocus).toHaveBeenCalled();
    expect(mockSetIsTyping).toHaveBeenCalledWith(false);
    expect(mockSetFocusedInputValues).toHaveBeenCalled();
  });

  it('focuses TO input when handleInputPress is called with TO', async () => {
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.TO);
    });

    expect(mockToInputFocus).toHaveBeenCalled();
    expect(mockSetIsTyping).toHaveBeenCalledWith(false);
    expect(mockSetFocusedInputValues).toHaveBeenCalled();
  });

  it('clears lockFormattingInputId when different from pressed input', async () => {
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: ConvertInputType.TO,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.FROM);
    });

    expect(mockSetLockFormattingInputId).toHaveBeenCalledWith(null);
  });

  it('does not clear lockFormattingInputId when same as pressed input', async () => {
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: ConvertInputType.FROM,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.FROM);
    });

    expect(mockSetLockFormattingInputId).not.toHaveBeenCalled();
  });

  it('sets cursor position after BTC suffix for FROM input', async () => {
    mockRenderValue.mockReturnValue('100 SAT');
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.FROM);
    });

    expect(mockFromInputSetNativeProps).toHaveBeenCalledWith({
      selection: { start: 3, end: 3 },
    });
  });

  it('focusPhysically focuses FROM input correctly', async () => {
    mockRenderValue.mockReturnValue('100');
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.focusPhysically(ConvertInputType.FROM);
    });

    expect(mockFromInputFocus).toHaveBeenCalled();
    expect(mockFromInputSetNativeProps).toHaveBeenCalledWith({
      selection: { start: 3, end: 3 },
    });
  });

  it('focusPhysically focuses TO input correctly', async () => {
    mockRenderValue.mockReturnValue('$100');
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.focusPhysically(ConvertInputType.TO);
    });

    expect(mockToInputFocus).toHaveBeenCalled();
    expect(mockToInputSetNativeProps).toHaveBeenCalledWith({
      selection: { start: 4, end: 4 },
    });
  });

  it('falls back to the raw FROM input and an empty value when nothing is formatted yet', async () => {
    mockRenderValue.mockReturnValue(undefined);
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: null,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.FROM);
    });

    expect(mockSetFocusedInputValues).toHaveBeenCalledWith(defaultInputValues.fromInput);
    expect(mockSetFocusedInputValues.mock.calls[0][0]).not.toBe(defaultInputValues.fromInput);
    expect(mockFromInputSetNativeProps).toHaveBeenCalledWith({
      selection: { start: 0, end: 0 },
    });
  });

  it('falls back to the raw TO input when nothing is formatted yet', async () => {
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: null,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.TO);
    });

    expect(mockSetFocusedInputValues).toHaveBeenCalledWith(defaultInputValues.toInput);
    expect(mockToInputSetNativeProps).toHaveBeenCalledWith({
      selection: { start: 3, end: 3 },
    });
  });

  it('prefers the formatted input over the raw one when focusing', async () => {
    const formatted = {
      ...defaultInputValues,
      toInput: { ...defaultInputValues.toInput, formattedAmount: '$5.00' },
    };
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: formatted,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.handleInputPress(ConvertInputType.TO);
    });

    expect(mockSetFocusedInputValues).toHaveBeenCalledWith(formatted.toInput);
  });

  it('does nothing to inputs whose refs are not mounted', async () => {
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef: { current: null },
        toInputRef: { current: null },
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await expect(
      act(() => {
        result.current.handleInputPress(ConvertInputType.FROM);
        result.current.focusPhysically(ConvertInputType.TO);
      }),
    ).resolves.toBeUndefined();
    expect(mockSetFocusedInputValues).toHaveBeenCalledWith(defaultInputValues.fromInput);
    expect(mockFromInputFocus).not.toHaveBeenCalled();
    expect(mockToInputFocus).not.toHaveBeenCalled();
  });

  it('focusPhysically places the caret at 0 when there is no value', async () => {
    mockRenderValue.mockReturnValue(undefined);
    const { result } = await renderHook(() =>
      useConversionOverlayFocus({
        uiLocked: false,
        lockFormattingInputId: null,
        setLockFormattingInputId: mockSetLockFormattingInputId,
        setIsTyping: mockSetIsTyping,
        inputFormattedValues: defaultInputValues,
        inputValues: defaultInputValues,
        renderValue: mockRenderValue,
        fromInputRef,
        toInputRef,
        setFocusedInputValues: mockSetFocusedInputValues,
      }),
    );

    await act(() => {
      result.current.focusPhysically(ConvertInputType.FROM);
    });

    expect(mockFromInputSetNativeProps).toHaveBeenCalledWith({
      selection: { start: 0, end: 0 },
    });
  });
});

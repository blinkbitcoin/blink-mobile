import { ConvertInputType } from '@app/components/transfer-amount-input';
import { WalletCurrency } from '@app/graphql/generated';
import { useConversionFormatting } from '@app/screens/conversion-flow/hooks/use-conversion-formatting';
import { DisplayCurrency } from '@app/types/amounts';
import { renderHook } from '@testing-library/react-native';

describe('useConversionFormatting', () => {
  const mockGetCurrencySymbol = jest.fn();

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

  const defaultInputFormattedValues = {
    formattedAmount: '100',
    fromInput: {
      id: ConvertInputType.FROM,
      currency: WalletCurrency.Btc,
      formattedAmount: '1,000 sats',
      isFocused: false,
      amount: { amount: 1000, currency: WalletCurrency.Btc, currencyCode: 'SAT' },
    },
    toInput: {
      id: ConvertInputType.TO,
      currency: WalletCurrency.Usd,
      formattedAmount: '$10.00',
      isFocused: false,
      amount: { amount: 1000, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    },
    currencyInput: {
      id: ConvertInputType.CURRENCY,
      currency: DisplayCurrency,
      formattedAmount: '$10.00',
      isFocused: false,
      amount: { amount: 1000, currency: DisplayCurrency, currencyCode: 'USD' },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetCurrencySymbol.mockReturnValue('$');
  });

  it('returns formatted value when not typing', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: defaultInputFormattedValues,
        isTyping: false,
        typingInputId: null,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.FROM)).toBe('1,000 sats');
  });

  it('returns typed value when typing for specific input', async () => {
    mockGetCurrencySymbol.mockReturnValue('$');
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: defaultInputFormattedValues,
        isTyping: true,
        typingInputId: ConvertInputType.TO,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.TO)).toBe('$100');
  });

  it('returns BTC value with SAT suffix when typing BTC', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: defaultInputFormattedValues,
        isTyping: true,
        typingInputId: ConvertInputType.FROM,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.FROM)).toBe('100 SAT');
  });

  it('returns empty string when no formatted amount', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: null,
        isTyping: false,
        typingInputId: null,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.FROM)).toBe('');
  });

  it('returns caret selection at end when no BTC suffix', async () => {
    mockGetCurrencySymbol.mockReturnValue('$');
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: defaultInputFormattedValues,
        isTyping: true,
        typingInputId: ConvertInputType.TO,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    const selection = result.current.caretSelectionFor(ConvertInputType.TO);
    expect(selection.start).toBe(4);
    expect(selection.end).toBe(4);
  });

  it('returns caret selection before BTC suffix', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: defaultInputFormattedValues,
        isTyping: true,
        typingInputId: ConvertInputType.FROM,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    const selection = result.current.caretSelectionFor(ConvertInputType.FROM);
    expect(selection.start).toBe(3);
    expect(selection.end).toBe(3);
  });

  it('returns typed value when lockFormattingInputId matches', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: defaultInputFormattedValues,
        isTyping: false,
        typingInputId: null,
        lockFormattingInputId: ConvertInputType.CURRENCY,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.CURRENCY)).toBe('$100');
  });

  it('returns an empty typed value when typing with no formatted values yet', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: null,
        isTyping: true,
        typingInputId: ConvertInputType.TO,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.TO)).toBe('');
    expect(result.current.caretSelectionFor(ConvertInputType.TO)).toEqual({
      start: 0,
      end: 0,
    });
    expect(mockGetCurrencySymbol).not.toHaveBeenCalled();
  });

  it('returns an empty typed value when the typed digits are empty', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: { ...defaultInputFormattedValues, formattedAmount: '' },
        isTyping: true,
        typingInputId: ConvertInputType.FROM,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.FROM)).toBe('');
  });

  it('returns the formatted TO and display currency values when not typing', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: {
          ...defaultInputFormattedValues,
          currencyInput: {
            ...defaultInputFormattedValues.currencyInput,
            formattedAmount: '€9.00',
          },
        },
        isTyping: false,
        typingInputId: null,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.TO)).toBe('$10.00');
    expect(result.current.renderValue(ConvertInputType.CURRENCY)).toBe('€9.00');
  });

  it('shows the formatted value for an input other than the one being typed in', async () => {
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: defaultInputFormattedValues,
        isTyping: true,
        typingInputId: ConvertInputType.FROM,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.TO)).toBe('$10.00');
  });

  it('prefixes the display currency symbol for the currency input while typing', async () => {
    mockGetCurrencySymbol.mockReturnValue('€');
    const { result } = await renderHook(() =>
      useConversionFormatting({
        inputValues: defaultInputValues,
        inputFormattedValues: defaultInputFormattedValues,
        isTyping: true,
        typingInputId: ConvertInputType.CURRENCY,
        lockFormattingInputId: null,
        displayCurrency: DisplayCurrency,
        getCurrencySymbol: mockGetCurrencySymbol,
      }),
    );

    expect(result.current.renderValue(ConvertInputType.CURRENCY)).toBe('€100');
    expect(mockGetCurrencySymbol).toHaveBeenCalledWith({ currency: DisplayCurrency });
  });
});

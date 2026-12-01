import { Key } from '@app/components/amount-input-screen/number-pad-reducer';
import {
  AmountInputScreen,
  type AmountInputScreenProps,
  ConvertInputType,
} from '@app/components/transfer-amount-input/amount-input-screen';
import type {
  InputField,
  InputValues,
} from '@app/screens/conversion-flow/use-convert-money-details';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import { act, render } from '@testing-library/react-native';

// Unlike amount-input-screen.spec.tsx, this file keeps the real number pad
// reducer and the real debounce hook: keys are pressed through the UI's
// onKeyPress and the debounce is driven with fake timers.

type CurrencyInfoEntry = {
  symbol: string;
  minorUnitToMajorUnitOffset: number;
  showFractionDigits: boolean;
  currencyCode: string;
};

const baseCurrencyInfo: Record<WalletOrDisplayCurrency, CurrencyInfoEntry> = {
  BTC: {
    symbol: '',
    minorUnitToMajorUnitOffset: 0,
    showFractionDigits: false,
    currencyCode: 'SAT',
  },
  USD: {
    symbol: '$',
    minorUnitToMajorUnitOffset: 2,
    showFractionDigits: true,
    currencyCode: 'USD',
  },
  DisplayCurrency: {
    symbol: '$',
    minorUnitToMajorUnitOffset: 2,
    showFractionDigits: true,
    currencyCode: 'USD',
  },
};

let mockCurrencyInfo = baseCurrencyInfo;

const mockFormatMoneyAmount = jest.fn(
  ({
    moneyAmount,
    isApproximate,
  }: {
    moneyAmount: MoneyAmount<WalletOrDisplayCurrency>;
    isApproximate?: boolean;
  }) => `${isApproximate ? '~' : ''}${moneyAmount.amount} ${moneyAmount.currency}`,
);

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    currencyInfo: mockCurrencyInfo,
    formatMoneyAmount: mockFormatMoneyAmount,
    zeroDisplayAmount: { amount: 0, currency: 'DisplayCurrency', currencyCode: 'USD' },
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AmountInputScreen: {
        maxAmountExceeded: ({ maxAmount }: { maxAmount: string }) =>
          `Maximum amount exceeded: ${maxAmount}`,
        minAmountNotMet: ({ minAmount }: { minAmount: string }) =>
          `Minimum amount not met: ${minAmount}`,
      },
    },
  }),
}));

type UiProps = {
  errorMessage: string;
  onKeyPress: (key: Key) => void;
  disabledKeys: ReadonlySet<Key>;
  disabled: boolean;
};

let mockUiProps: UiProps | undefined;

jest.mock('@app/components/transfer-amount-input/amount-input-screen-ui', () => ({
  AmountInputScreenUI: (props: UiProps) => {
    mockUiProps = props;
    const ReactNative = jest.requireActual('react-native');
    return <ReactNative.Text testID="error-message">{props.errorMessage}</ReactNative.Text>;
  },
}));

const uiProps = (): UiProps => {
  if (!mockUiProps) throw new Error('AmountInputScreenUI has not rendered');
  return mockUiProps;
};

const press = async (...keys: Key[]) => {
  for (const key of keys) {
    await act(() => uiProps().onKeyPress(key));
  }
};

const DEBOUNCE_MS = 600;

const settle = async () => act(() => jest.advanceTimersByTime(DEBOUNCE_MS));

// BTC is worth a tenth of a cent per sat here, so conversions are visible in
// the assertions; USD and the display currency are the same money.
const convertMoneyAmount = jest.fn(
  (
    moneyAmount: MoneyAmount<WalletOrDisplayCurrency>,
    toCurrency: WalletOrDisplayCurrency,
  ): MoneyAmount<WalletOrDisplayCurrency> => {
    const currencyCode = toCurrency === 'BTC' ? 'SAT' : 'USD';
    if (moneyAmount.currency === toCurrency) return { ...moneyAmount };
    if (toCurrency === 'BTC') {
      return { amount: moneyAmount.amount * 10, currency: toCurrency, currencyCode };
    }
    if (moneyAmount.currency === 'BTC') {
      return {
        amount: Math.round(moneyAmount.amount / 10),
        currency: toCurrency,
        currencyCode,
      };
    }
    return { amount: moneyAmount.amount, currency: toCurrency, currencyCode };
  },
);

const btc = (amount: number): MoneyAmount<WalletOrDisplayCurrency> => ({
  amount,
  currency: 'BTC',
  currencyCode: 'SAT',
});
const usd = (amount: number): MoneyAmount<WalletOrDisplayCurrency> => ({
  amount,
  currency: 'USD',
  currencyCode: 'USD',
});
const display = (amount: number): MoneyAmount<WalletOrDisplayCurrency> => ({
  amount,
  currency: 'DisplayCurrency',
  currencyCode: 'USD',
});

const field = (
  id: ConvertInputType,
  amount: MoneyAmount<WalletOrDisplayCurrency>,
  formattedAmount = '',
): InputField => ({
  id: id as InputField['id'],
  currency: amount.currency,
  formattedAmount,
  isFocused: false,
  amount,
});

const makeInputValues = ({
  from = btc(0),
  to = usd(0),
  currency = display(0),
  formatted = { from: '', to: '', currency: '' },
}: {
  from?: MoneyAmount<WalletOrDisplayCurrency>;
  to?: MoneyAmount<WalletOrDisplayCurrency>;
  currency?: MoneyAmount<WalletOrDisplayCurrency>;
  formatted?: { from?: string; to?: string; currency?: string };
} = {}): InputValues => ({
  formattedAmount: '',
  fromInput: field(ConvertInputType.FROM, from, formatted.from),
  toInput: field(ConvertInputType.TO, to, formatted.to),
  currencyInput: field(ConvertInputType.CURRENCY, currency, formatted.currency),
});

const focusOn = (
  id: ConvertInputType,
  amount: MoneyAmount<WalletOrDisplayCurrency>,
): InputField => ({ ...field(id, amount), isFocused: true });

type ScreenProps = Partial<AmountInputScreenProps>;

const renderScreen = async (props: ScreenProps = {}) => {
  const onAmountChange = jest.fn();
  const onSetFormattedAmount = jest.fn();
  const element = (overrides: ScreenProps) => (
    <AmountInputScreen
      inputValues={makeInputValues()}
      onAmountChange={onAmountChange}
      convertMoneyAmount={convertMoneyAmount as AmountInputScreenProps['convertMoneyAmount']}
      onSetFormattedAmount={onSetFormattedAmount}
      focusedInput={null}
      {...props}
      {...overrides}
    />
  );
  const utils = await render(element({}));
  return {
    ...utils,
    onAmountChange,
    onSetFormattedAmount,
    rerenderWith: async (overrides: ScreenProps) => utils.rerender(element(overrides)),
    lastFormatted: (): InputValues => onSetFormattedAmount.mock.calls.at(-1)?.[0],
  };
};

describe('AmountInputScreen with the real number pad and debounce', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockUiProps = undefined;
    mockCurrencyInfo = baseCurrencyInfo;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('typing', () => {
    it('reports typing at the first key only and the end of typing once the debounce fires', async () => {
      const onTypingChange = jest.fn();
      const { onAmountChange } = await renderScreen({ onTypingChange });

      await press(Key[1], Key[2]);
      expect(onTypingChange.mock.calls).toEqual([[true, null]]);
      expect(onAmountChange).not.toHaveBeenCalled();

      await settle();

      expect(onTypingChange.mock.calls).toEqual([
        [true, null],
        [false, null],
      ]);
      // "12" typed into the display currency is 12 major units, so 1200 cents
      expect(onAmountChange).toHaveBeenCalledWith(display(1200));
    });

    it('pushes the formatted number pad to the parent on each key while typing', async () => {
      const { lastFormatted } = await renderScreen();

      await press(Key[1]);
      expect(lastFormatted().formattedAmount).toBe('1');

      await press(Key.Decimal, Key[5]);
      expect(lastFormatted().formattedAmount).toBe('1.5');
    });

    it('does not push again while typing when nothing the parent sees changed', async () => {
      const { onSetFormattedAmount, rerenderWith } = await renderScreen();

      await press(Key[1]);
      const calls = onSetFormattedAmount.mock.calls.length;

      // A new inputValues object with the same content re-runs the effect
      await rerenderWith({ inputValues: makeInputValues() });

      expect(onSetFormattedAmount).toHaveBeenCalledTimes(calls);
    });

    it('clears the error while typing and only validates once typing stops', async () => {
      const { getByTestId } = await renderScreen({ maxAmount: display(500) });

      await press(Key[9]);
      expect(getByTestId('error-message').props.children).toBe('');

      await settle();
      expect(getByTestId('error-message').props.children).toBe(
        'Maximum amount exceeded: 500 DisplayCurrency',
      );
    });

    it('disables backspace on an empty pad and decimal once a decimal is typed', async () => {
      await renderScreen();
      expect([...uiProps().disabledKeys]).toEqual([Key.Backspace]);

      await press(Key[1], Key.Decimal);
      expect([...uiProps().disabledKeys]).toEqual([Key.Decimal]);
    });

    it('passes disabled through and defaults it to false', async () => {
      await renderScreen();
      expect(uiProps().disabled).toBe(false);
    });

    it('calls onAfterRecalc after every recalculation', async () => {
      const onAfterRecalc = jest.fn();
      await renderScreen({ onAfterRecalc });

      await press(Key[3]);
      await settle();

      expect(onAfterRecalc).toHaveBeenCalledTimes(1);
    });
  });

  describe('recalculation', () => {
    it("converts the typed amount into each input's currency, approximating the others", async () => {
      const { lastFormatted, onAmountChange } = await renderScreen({
        focusedInput: focusOn(ConvertInputType.TO, usd(0)),
      });

      await press(Key[2]);
      await settle();

      expect(onAmountChange).toHaveBeenLastCalledWith(usd(200));
      expect(lastFormatted()).toEqual({
        formattedAmount: '2.00',
        fromInput: {
          id: ConvertInputType.FROM,
          currency: 'BTC',
          formattedAmount: '~2000 BTC',
          isFocused: false,
          amount: btc(2000),
        },
        toInput: {
          id: ConvertInputType.TO,
          currency: 'USD',
          formattedAmount: '200 USD',
          isFocused: true,
          amount: usd(200),
        },
        currencyInput: {
          id: ConvertInputType.CURRENCY,
          currency: 'DisplayCurrency',
          formattedAmount: '~200 DisplayCurrency',
          isFocused: false,
          amount: display(200),
        },
      });
    });

    it("keeps the parent's formatted amount frozen while lockFormattingUntilBlur is on", async () => {
      const { lastFormatted } = await renderScreen({
        lockFormattingUntilBlur: true,
        focusedInput: focusOn(ConvertInputType.CURRENCY, display(0)),
      });

      await press(Key[1], Key.Decimal);
      await settle();

      // Formatted from the recalculated amount this would read "1.00"; frozen
      // it keeps what the pad showed: "1."
      expect(lastFormatted().formattedAmount).toBe('1.');
    });

    it('reformats from the recalculated amount when formatting is not locked', async () => {
      const { lastFormatted } = await renderScreen({
        focusedInput: focusOn(ConvertInputType.CURRENCY, display(0)),
      });

      await press(Key[1], Key.Decimal);
      await settle();

      expect(lastFormatted().formattedAmount).toBe('1.00');
    });

    it('does nothing when the pad is emptied before anything was pushed', async () => {
      const { onAmountChange, onSetFormattedAmount } = await renderScreen({
        initialAmount: display(0),
      });

      await settle();

      expect(onAmountChange).not.toHaveBeenCalled();
      expect(onSetFormattedAmount).not.toHaveBeenCalled();
    });

    it.each([
      ['the from input', { from: btc(3000), to: usd(300) }, btc(3000)],
      ['the to input', { from: btc(0), to: usd(300) }, usd(300)],
      ['the currency input', { from: btc(0), to: usd(0), currency: display(0) }, display(0)],
    ])("falls back to %s's amount when the pad is cleared", async (_label, amounts, expected) => {
      const inputValues = makeInputValues(amounts);
      const { onAmountChange, lastFormatted } = await renderScreen({
        inputValues,
        focusedInput: focusOn(ConvertInputType.CURRENCY, display(0)),
      });

      await press(Key[1], Key.Backspace);
      await settle();

      expect(onAmountChange).toHaveBeenLastCalledWith(expected);
      // An empty pad blanks every formatted field
      expect(lastFormatted().formattedAmount).toBe('');
      expect(lastFormatted().fromInput.formattedAmount).toBe('');
      expect(lastFormatted().toInput.formattedAmount).toBe('');
      expect(lastFormatted().currencyInput.formattedAmount).toBe('');
    });

    it('blanks the formatted fields when a zero amount is typed', async () => {
      const { lastFormatted, onAmountChange } = await renderScreen({
        focusedInput: focusOn(ConvertInputType.FROM, btc(0)),
      });

      await press(Key[0]);
      await settle();

      expect(onAmountChange).toHaveBeenLastCalledWith(btc(0));
      // A zero amount formats as an empty pad, so the parent sees "" rather than "0"
      expect(lastFormatted().formattedAmount).toBe('');
      expect(lastFormatted().fromInput.formattedAmount).toBe('');
    });

    it('uses the 600ms default debounce', async () => {
      const { onAmountChange } = await renderScreen();

      await press(Key[1]);
      await act(() => jest.advanceTimersByTime(599));
      expect(onAmountChange).not.toHaveBeenCalled();

      await act(() => jest.advanceTimersByTime(1));
      expect(onAmountChange).toHaveBeenCalledTimes(1);
    });

    it('honours a custom debounce', async () => {
      const { onAmountChange } = await renderScreen({ debounceMs: 100 });

      await press(Key[1]);
      await act(() => jest.advanceTimersByTime(100));

      expect(onAmountChange).toHaveBeenCalledTimes(1);
    });
  });

  describe('an initial amount', () => {
    it('loads it into the pad and recalculates without any typing', async () => {
      const { onAmountChange } = await renderScreen({ initialAmount: usd(1234) });

      await act(() => uiProps().onKeyPress(Key[5]));
      await settle();

      // The pad holds 12.34 with both minor digits used, so the extra "5" is dropped
      expect(onAmountChange).toHaveBeenLastCalledWith(usd(1234));
    });

    it('recalculates on its own after loading', async () => {
      const { onAmountChange, rerenderWith } = await renderScreen();

      await rerenderWith({ initialAmount: btc(25000) });
      await settle();

      expect(onAmountChange).toHaveBeenLastCalledWith(btc(25000));
    });
  });

  describe('focusing an input', () => {
    it('loads the focused amount into the pad and strips or adds the approximate prefix', async () => {
      const inputValues = makeInputValues({
        from: btc(1000),
        to: usd(100),
        currency: display(100),
        formatted: { from: '~ 1000 sats', to: '$1.00', currency: '~ $1.00' },
      });
      const { lastFormatted } = await renderScreen({
        inputValues,
        focusedInput: focusOn(ConvertInputType.FROM, btc(1000)),
      });

      expect(lastFormatted()).toEqual({
        ...inputValues,
        formattedAmount: '1,000',
        fromInput: {
          ...inputValues.fromInput,
          isFocused: true,
          formattedAmount: '1000 sats',
        },
        toInput: { ...inputValues.toInput, isFocused: false, formattedAmount: '~ $1.00' },
        currencyInput: {
          ...inputValues.currencyInput,
          isFocused: false,
          formattedAmount: '~ $1.00',
        },
      });
    });

    it.each([ConvertInputType.FROM, ConvertInputType.TO, ConvertInputType.CURRENCY])(
      'treats missing formatted amounts as empty when focusing %s',
      async (id) => {
        const base = makeInputValues();
        const missing = undefined as unknown as string;
        const inputValues: InputValues = {
          ...base,
          fromInput: { ...base.fromInput, formattedAmount: missing },
          toInput: { ...base.toInput, formattedAmount: missing },
          currencyInput: { ...base.currencyInput, formattedAmount: missing },
        };
        const { lastFormatted } = await renderScreen({
          inputValues,
          focusedInput: focusOn(id, display(0)),
        });

        const pushed = lastFormatted();
        expect(pushed.fromInput.formattedAmount).toBe('');
        expect(pushed.toInput.formattedAmount).toBe('');
        expect(pushed.currencyInput.formattedAmount).toBe('');
        expect(pushed.fromInput.isFocused).toBe(id === ConvertInputType.FROM);
        expect(pushed.toInput.isFocused).toBe(id === ConvertInputType.TO);
        expect(pushed.currencyInput.isFocused).toBe(id === ConvertInputType.CURRENCY);
      },
    );

    it('formats a sub-unit amount with its leading zeros', async () => {
      const { lastFormatted } = await renderScreen({
        focusedInput: focusOn(ConvertInputType.TO, usd(5)),
      });

      expect(lastFormatted().formattedAmount).toBe('0.05');
    });

    it('drops the minor digits of a currency that hides them', async () => {
      mockCurrencyInfo = {
        ...baseCurrencyInfo,
        DisplayCurrency: {
          ...baseCurrencyInfo.DisplayCurrency,
          showFractionDigits: false,
        },
      };
      const first = await renderScreen({
        focusedInput: focusOn(ConvertInputType.CURRENCY, display(5)),
      });
      expect(first.lastFormatted().formattedAmount).toBe('0');
      await first.unmount();

      const second = await renderScreen({
        focusedInput: focusOn(ConvertInputType.CURRENCY, display(1234)),
      });
      expect(second.lastFormatted().formattedAmount).toBe('12');
    });

    it('ignores a re-render that keeps the same focused id, amount and currency', async () => {
      const { onSetFormattedAmount, rerenderWith } = await renderScreen({
        focusedInput: focusOn(ConvertInputType.FROM, btc(10)),
      });
      const calls = onSetFormattedAmount.mock.calls.length;

      await rerenderWith({ focusedInput: focusOn(ConvertInputType.FROM, btc(10)) });

      expect(onSetFormattedAmount).toHaveBeenCalledTimes(calls);
    });

    it('does not push again when a new focus leaves the visible values unchanged', async () => {
      const { onSetFormattedAmount, rerenderWith } = await renderScreen({
        focusedInput: focusOn(ConvertInputType.FROM, btc(0)),
      });
      const calls = onSetFormattedAmount.mock.calls.length;

      // Different signature (currency), same formatted output
      await rerenderWith({ focusedInput: focusOn(ConvertInputType.FROM, usd(0)) });

      expect(onSetFormattedAmount).toHaveBeenCalledTimes(calls);
    });

    it('does nothing without a focused input', async () => {
      const { onSetFormattedAmount } = await renderScreen();

      expect(onSetFormattedAmount).not.toHaveBeenCalled();
    });

    it('recalculates after focusing an input whose amount differs from an empty pad', async () => {
      const { onAmountChange, rerenderWith } = await renderScreen({
        focusedInput: focusOn(ConvertInputType.TO, usd(700)),
      });

      // The forced debounce only arms on the next render
      await rerenderWith({ inputValues: makeInputValues() });
      await settle();

      expect(onAmountChange).toHaveBeenLastCalledWith(usd(700));
    });
  });

  describe('limits', () => {
    it('shows no error within the limits', async () => {
      const { getByTestId } = await renderScreen({
        maxAmount: display(1000),
        minAmount: display(100),
      });

      await press(Key[5]);
      await settle();

      expect(getByTestId('error-message').props.children).toBe('');
    });

    it("reports the maximum in the pad's currency when it is exceeded", async () => {
      const { getByTestId } = await renderScreen({ maxAmount: btc(1000) });

      await press(Key[2]);
      await settle();

      // 200 cents is 2000 sats, over the 1000 sat maximum, which is shown as 100 cents
      expect(getByTestId('error-message').props.children).toBe(
        'Maximum amount exceeded: 100 DisplayCurrency',
      );
      expect(convertMoneyAmount).toHaveBeenCalledWith(btc(1000), 'DisplayCurrency');
    });

    it('reports the minimum when a non-zero amount is below it', async () => {
      const { getByTestId } = await renderScreen({ minAmount: btc(5000) });

      await press(Key[2]);
      await settle();

      expect(getByTestId('error-message').props.children).toBe(
        'Minimum amount not met: 500 DisplayCurrency',
      );
    });

    it('does not apply the minimum to an empty pad', async () => {
      const { getByTestId } = await renderScreen({ minAmount: display(100) });

      expect(getByTestId('error-message').props.children).toBe('');
    });
  });
});

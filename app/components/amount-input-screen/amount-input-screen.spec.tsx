import { AmountInputScreen } from '@app/components/amount-input-screen/amount-input-screen';
import type { AmountInputScreenUIProps } from '@app/components/amount-input-screen/amount-input-screen-ui';
import { Key } from '@app/components/amount-input-screen/number-pad-reducer';
import { WalletCurrency } from '@app/graphql/generated';
import type { CurrencyInfo } from '@app/hooks/use-display-currency';
import type { ConvertMoneyAmount } from '@app/screens/send-bitcoin-screen/payment-details';
import {
  DisplayCurrency,
  type MoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import { act, render } from '@testing-library/react-native';
import { withDeviceLocale } from '../../../__tests__/helpers/device-locale';

type Amount = MoneyAmount<WalletOrDisplayCurrency>;

const mockWriteQuery = jest.fn();
const mockClient = { writeQuery: mockWriteQuery };
const mockPreferred: { data?: { preferredAmountCurrency: string } } = {};
const mockFormatMoneyAmount = jest.fn();
const mockGetSecondaryAmount = jest.fn();
const mockZeroDisplayAmount = {
  amount: 0,
  currency: 'DisplayCurrency',
  currencyCode: 'EUR',
};

const defaultCurrencyInfo: Record<WalletOrDisplayCurrency, CurrencyInfo> = {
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
    symbol: '€',
    minorUnitToMajorUnitOffset: 2,
    showFractionDigits: true,
    currencyCode: 'EUR',
  },
};

// Swapped per test; must stay the same object across renders of one test.
let mockCurrencyInfo = defaultCurrencyInfo;

jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => mockClient,
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  usePreferredAmountCurrencyQuery: () => mockPreferred,
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    currencyInfo: mockCurrencyInfo,
    formatMoneyAmount: mockFormatMoneyAmount,
    getSecondaryAmountIfCurrencyIsDifferent: mockGetSecondaryAmount,
    zeroDisplayAmount: mockZeroDisplayAmount,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AmountInputScreen: {
        maxAmountExceeded: ({ maxAmount }: { maxAmount: string }) =>
          `Maximum amount exceeded: ${maxAmount}`,
        exceedsAvailableBalance: ({ maxAmount }: { maxAmount: string }) =>
          `Exceeds available balance: ${maxAmount}`,
        minAmountNotMet: ({ minAmount }: { minAmount: string }) =>
          `Minimum amount not met: ${minAmount}`,
      },
    },
  }),
}));

let mockUiProps: AmountInputScreenUIProps;

jest.mock('@app/components/amount-input-screen/amount-input-screen-ui', () => ({
  AmountInputScreenUI: (props: AmountInputScreenUIProps) => {
    mockUiProps = props;
    return null;
  },
}));

/** Changes only the currency: one unit converts to one unit, which keeps amounts legible. */
const convertSpy = jest.fn(
  (amount: Amount, currency: WalletOrDisplayCurrency): Amount => ({
    amount: amount.amount,
    currency,
    currencyCode: mockCurrencyInfo[currency].currencyCode,
  }),
);

const convertMoneyAmount = convertSpy as unknown as ConvertMoneyAmount;

const sats = (amount: number): Amount => ({
  amount,
  currency: WalletCurrency.Btc,
  currencyCode: 'SAT',
});
const cents = (amount: number): Amount => ({
  amount,
  currency: DisplayCurrency,
  currencyCode: 'EUR',
});

const ui = () => mockUiProps;

const pressKeys = (...keys: Key[]) => {
  for (const key of keys) act(() => ui().onKeyPress(key));
};

/** Presses the submit button; fails the test if the screen offers none. */
const pressSetAmount = () => {
  const { onSetAmountPress } = ui();
  expect(onSetAmountPress).toBeDefined();
  act(() => onSetAmountPress?.());
};

/** Toggles the primary currency; fails the test if the screen offers no toggle. */
const pressToggleCurrency = () => {
  const { onToggleCurrency } = ui();
  expect(onToggleCurrency).toBeDefined();
  act(() => onToggleCurrency?.());
};

describe('AmountInputScreen', () => {
  withDeviceLocale('en-US');

  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrencyInfo = defaultCurrencyInfo;
    mockPreferred.data = undefined;
    mockFormatMoneyAmount.mockImplementation(
      ({ moneyAmount, noSymbol }: { moneyAmount: Amount; noSymbol?: boolean }) =>
        `${noSymbol ? '' : 'fmt:'}${moneyAmount.amount} ${moneyAmount.currencyCode}`,
    );
    mockGetSecondaryAmount.mockReturnValue(undefined);
  });

  describe('starting amount', () => {
    it('starts empty in display currency without an amount or a preference', () => {
      render(
        <AmountInputScreen
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().primaryCurrencyCode).toBe('EUR');
      expect(ui().primaryCurrencySymbol).toBe('€');
      expect(ui().primaryCurrencyFormattedAmount).toBe('');
      expect(ui().disabledKeys).toEqual(new Set([Key.Backspace]));
    });

    it('starts in display currency when that was the last one used', () => {
      mockPreferred.data = { preferredAmountCurrency: 'display' };

      render(
        <AmountInputScreen
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().primaryCurrencyCode).toBe('EUR');
    });

    it('starts in the wallet currency when that was the last one used', () => {
      mockPreferred.data = { preferredAmountCurrency: 'default' };

      render(
        <AmountInputScreen
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      // Wallet currencies are labelled by their currency, not their code.
      expect(ui().primaryCurrencyCode).toBe('BTC');
      expect(ui().primaryCurrencyFormattedAmount).toBe('0 SAT');
      expect(ui().disabledKeys).toEqual(new Set([Key.Backspace, Key.Decimal]));
    });

    it('lets the preference win over an initial amount without an amount', () => {
      mockPreferred.data = { preferredAmountCurrency: 'default' };

      render(
        <AmountInputScreen
          initialAmount={{ currency: DisplayCurrency, currencyCode: 'EUR' } as Amount}
          walletCurrency={WalletCurrency.Usd}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().primaryCurrencyCode).toBe('USD');
      expect(ui().primaryCurrencySymbol).toBe('$');
    });

    // Looks off: with no preference, an initial amount whose amount is missing
    // is used as the starting state anyway, and reading its amount crashes the
    // render instead of falling back to the zero display amount.
    it('crashes on an initial amount without an amount when there is no preference', () => {
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      expect(() =>
        render(
          <AmountInputScreen
            initialAmount={{ currency: WalletCurrency.Btc, currencyCode: 'SAT' } as Amount}
            walletCurrency={WalletCurrency.Btc}
            convertMoneyAmount={convertMoneyAmount}
          />,
        ),
      ).toThrow(TypeError);

      consoleError.mockRestore();
    });

    it('uses the initial amount over the preference', () => {
      mockPreferred.data = { preferredAmountCurrency: 'display' };

      render(
        <AmountInputScreen
          initialAmount={sats(1500)}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().primaryCurrencyCode).toBe('BTC');
      expect(ui().primaryCurrencyFormattedAmount).toBe('1,500 SAT');
    });

    it('shows a cent amount below one unit with its leading zeros', () => {
      render(
        <AmountInputScreen
          initialAmount={cents(5)}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().primaryCurrencyFormattedAmount).toBe('0.05');
      expect(ui().disabledKeys).toEqual(new Set([Key.Decimal]));
    });

    it('splits a larger cent amount into units and cents', () => {
      render(
        <AmountInputScreen
          initialAmount={cents(123456)}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().primaryCurrencyFormattedAmount).toBe('1,234.56');
    });

    describe('for a display currency that hides its fraction digits', () => {
      beforeEach(() => {
        mockCurrencyInfo = {
          ...defaultCurrencyInfo,
          DisplayCurrency: {
            symbol: '¥',
            minorUnitToMajorUnitOffset: 2,
            showFractionDigits: false,
            currencyCode: 'JPY',
          },
        };
      });

      // Pinned as-is: with the fraction hidden, an amount below one unit shows
      // as a bare "0" and its minor units are lost from the number pad.
      it('shows an amount below one unit as 0', () => {
        render(
          <AmountInputScreen
            initialAmount={{ amount: 5, currency: DisplayCurrency, currencyCode: 'JPY' }}
            walletCurrency={WalletCurrency.Btc}
            convertMoneyAmount={convertMoneyAmount}
          />,
        );

        expect(ui().primaryCurrencyFormattedAmount).toBe('0');
        expect(ui().disabledKeys).toEqual(new Set([Key.Decimal]));
      });

      it('drops the minor units of a larger amount', () => {
        render(
          <AmountInputScreen
            initialAmount={{
              amount: 12345,
              currency: DisplayCurrency,
              currencyCode: 'JPY',
            }}
            walletCurrency={WalletCurrency.Btc}
            convertMoneyAmount={convertMoneyAmount}
          />,
        );

        expect(ui().primaryCurrencyFormattedAmount).toBe('123');
      });
    });

    it('follows a new initial amount passed in later', () => {
      const { rerender } = render(
        <AmountInputScreen
          initialAmount={sats(10)}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      rerender(
        <AmountInputScreen
          initialAmount={cents(250)}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().primaryCurrencyCode).toBe('EUR');
      expect(ui().primaryCurrencyFormattedAmount).toBe('2.50');
    });
  });

  describe('typing an amount', () => {
    const renderAndSubmit = (initialAmount?: Amount) => {
      const setAmount = jest.fn();
      render(
        <AmountInputScreen
          initialAmount={initialAmount}
          setAmount={setAmount}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );
      return setAmount;
    };

    it('turns typed units and cents into a minor-unit amount', () => {
      const setAmount = renderAndSubmit();

      pressKeys(Key[1], Key[2], Key.Decimal, Key[3], Key[4]);
      expect(ui().primaryCurrencyFormattedAmount).toBe('12.34');
      pressSetAmount();

      expect(setAmount).toHaveBeenCalledWith(cents(1234));
    });

    it('pads a single typed cent digit to tens of cents', () => {
      const setAmount = renderAndSubmit();

      pressKeys(Key[3], Key.Decimal, Key[5]);
      pressSetAmount();

      expect(setAmount).toHaveBeenCalledWith(cents(350));
    });

    it('turns typed sats into the same number of sats', () => {
      const setAmount = renderAndSubmit(sats(0));

      pressKeys(Key[4], Key[2]);
      pressSetAmount();

      expect(setAmount).toHaveBeenCalledWith(sats(42));
    });

    it('removes the last digit on backspace', () => {
      renderAndSubmit(sats(0));

      pressKeys(Key[4], Key[2], Key.Backspace);

      expect(ui().primaryCurrencyFormattedAmount).toBe('4 SAT');
    });

    it("takes a pasted number, rounded to the currency's decimals", () => {
      const setAmount = renderAndSubmit();

      act(() => ui().onPaste(7.129));
      expect(ui().primaryCurrencyFormattedAmount).toBe('7.13');
      pressSetAmount();

      expect(setAmount).toHaveBeenCalledWith(cents(713));
    });

    it('empties the amount on clear', () => {
      renderAndSubmit(cents(999));

      act(() => ui().onClearAmount());

      expect(ui().primaryCurrencyFormattedAmount).toBe('');
    });
  });

  describe('submitting', () => {
    it('offers no submit without a setAmount callback', () => {
      render(
        <AmountInputScreen
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().onSetAmountPress).toBeUndefined();
      expect(ui().setAmountDisabled).toBe(false);
    });

    it('remembers display currency as the preferred one', () => {
      const setAmount = jest.fn();
      render(
        <AmountInputScreen
          initialAmount={cents(100)}
          setAmount={setAmount}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      pressSetAmount();

      expect(mockWriteQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { __typename: 'Query', preferredAmountCurrency: 'display' },
        }),
      );
      expect(setAmount).toHaveBeenCalledWith(cents(100));
    });

    it('remembers the wallet currency as the preferred one', () => {
      render(
        <AmountInputScreen
          initialAmount={sats(100)}
          setAmount={jest.fn()}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      pressSetAmount();

      expect(mockWriteQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { __typename: 'Query', preferredAmountCurrency: 'default' },
        }),
      );
    });
  });

  describe('secondary amount', () => {
    beforeEach(() => {
      // Like the real hook: the other side of the pair, wallet or display.
      mockGetSecondaryAmount.mockImplementation(
        ({
          primaryAmount,
          walletAmount,
          displayAmount,
        }: {
          primaryAmount: Amount;
          walletAmount: Amount;
          displayAmount: Amount;
        }) => (primaryAmount.currency === DisplayCurrency ? walletAmount : displayAmount),
      );
    });

    it('asks for the secondary amount with the wallet and display conversions', () => {
      render(
        <AmountInputScreen
          initialAmount={cents(250)}
          walletCurrency={WalletCurrency.Usd}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(mockGetSecondaryAmount).toHaveBeenLastCalledWith({
        primaryAmount: cents(250),
        walletAmount: { amount: 250, currency: WalletCurrency.Usd, currencyCode: 'USD' },
        displayAmount: cents(250),
      });
    });

    it('shows the secondary amount without symbol, and its currency', () => {
      render(
        <AmountInputScreen
          initialAmount={cents(250)}
          walletCurrency={WalletCurrency.Usd}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().secondaryCurrencyCode).toBe('USD');
      expect(ui().secondaryCurrencySymbol).toBe('$');
      expect(ui().secondaryCurrencyFormattedAmount).toBe('250 USD');
    });

    it('swaps primary and secondary on toggle', () => {
      render(
        <AmountInputScreen
          initialAmount={cents(250)}
          walletCurrency={WalletCurrency.Usd}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      pressToggleCurrency();

      expect(ui().primaryCurrencyCode).toBe('USD');
      expect(ui().primaryCurrencyFormattedAmount).toBe('2.50');
      expect(ui().secondaryCurrencyCode).toBe('EUR');
    });

    it('offers no toggle and no secondary row without a secondary amount', () => {
      mockGetSecondaryAmount.mockReturnValue(undefined);
      render(
        <AmountInputScreen
          initialAmount={cents(250)}
          walletCurrency={WalletCurrency.Usd}
          convertMoneyAmount={convertMoneyAmount}
        />,
      );

      expect(ui().onToggleCurrency).toBeUndefined();
      expect(ui().secondaryCurrencyCode).toBeUndefined();
      expect(ui().secondaryCurrencySymbol).toBeUndefined();
      expect(ui().secondaryCurrencyFormattedAmount).toBeUndefined();
    });
  });

  describe('limits', () => {
    const renderWithLimits = (
      initialAmount: Amount,
      limits: { maxAmount?: Amount; minAmount?: Amount; maxAmountIsBalance?: boolean },
    ) =>
      render(
        <AmountInputScreen
          initialAmount={initialAmount}
          setAmount={jest.fn()}
          walletCurrency={WalletCurrency.Btc}
          convertMoneyAmount={convertMoneyAmount}
          {...limits}
        />,
      );

    it('flags an amount above the maximum, in the primary currency', () => {
      renderWithLimits(cents(5000), { maxAmount: sats(1000) });

      expect(convertSpy).toHaveBeenCalledWith(sats(1000), DisplayCurrency);
      expect(ui().errorMessage).toBe('Maximum amount exceeded: fmt:1000 EUR');
      expect(ui().setAmountDisabled).toBe(true);
    });

    it('flags an amount above the balance as exceeding it', () => {
      renderWithLimits(sats(5000), { maxAmount: sats(1000), maxAmountIsBalance: true });

      expect(ui().errorMessage).toBe('Exceeds available balance: fmt:1000 SAT');
    });

    it('accepts an amount equal to the maximum', () => {
      renderWithLimits(sats(1000), { maxAmount: sats(1000) });

      expect(ui().errorMessage).toBe('');
      expect(ui().setAmountDisabled).toBe(false);
    });

    it('flags a non-zero amount below the minimum', () => {
      renderWithLimits(sats(5), { minAmount: sats(10) });

      expect(ui().errorMessage).toBe('Minimum amount not met: fmt:10 SAT');
      expect(ui().setAmountDisabled).toBe(true);
    });

    it('does not flag an empty amount as below the minimum', () => {
      renderWithLimits(sats(0), { minAmount: sats(10) });

      expect(ui().errorMessage).toBe('');
    });

    it('accepts an amount at the minimum', () => {
      renderWithLimits(sats(10), { minAmount: sats(10), maxAmount: sats(100) });

      expect(ui().errorMessage).toBe('');
    });

    it('reports only the maximum when both limits are broken at once', () => {
      // Pinned as-is: an inverted range (min above max) only ever shows the max error.
      renderWithLimits(sats(50), { minAmount: sats(100), maxAmount: sats(10) });

      expect(ui().errorMessage).toBe('Maximum amount exceeded: fmt:10 SAT');
    });
  });
});

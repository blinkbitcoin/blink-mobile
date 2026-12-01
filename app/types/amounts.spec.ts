import { WalletCurrency } from '@app/graphql/generated';
import {
  addMoneyAmounts,
  createToDisplayAmount,
  DisplayCurrency,
  greaterThan,
  greaterThanOrEqualTo,
  isNonZeroMoneyAmount,
  lessThan,
  lessThanOrEqualTo,
  moneyAmountIsCurrencyType,
  multiplyMoneyAmounts,
  subtractMoneyAmounts,
  toBtcMoneyAmount,
  toDisplayAmount,
  toUsdMoneyAmount,
  toWalletAmount,
  toWalletMoneyAmount,
  ZeroBtcMoneyAmount,
  ZeroUsdMoneyAmount,
} from '@app/types/amounts';

describe('toWalletMoneyAmount', () => {
  it('creates BTC money amount for BTC currency', () => {
    const result = toWalletMoneyAmount(50000, WalletCurrency.Btc);

    expect(result.amount).toBe(50000);
    expect(result.currency).toBe(WalletCurrency.Btc);
    expect(result.currencyCode).toBe('BTC');
  });

  it('creates USD money amount for USD currency', () => {
    const result = toWalletMoneyAmount(1500, WalletCurrency.Usd);

    expect(result.amount).toBe(1500);
    expect(result.currency).toBe(WalletCurrency.Usd);
    expect(result.currencyCode).toBe('USD');
  });

  it('uses absolute value for negative amounts', () => {
    const result = toWalletMoneyAmount(-1000, WalletCurrency.Btc);

    expect(result.amount).toBe(1000);
  });

  it('uses absolute value for negative USD amounts', () => {
    expect(toWalletMoneyAmount(-250, WalletCurrency.Usd)).toEqual({
      amount: 250,
      currency: WalletCurrency.Usd,
      currencyCode: 'USD',
    });
  });

  it('handles zero amount', () => {
    const result = toWalletMoneyAmount(0, WalletCurrency.Btc);

    expect(result.amount).toBe(0);
  });
});

describe('zero amounts', () => {
  it('defines a zero USD amount', () => {
    expect(ZeroUsdMoneyAmount).toEqual({
      amount: 0,
      currency: WalletCurrency.Usd,
      currencyCode: 'USD',
    });
  });

  it('defines a zero BTC amount', () => {
    expect(ZeroBtcMoneyAmount).toEqual({
      amount: 0,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    });
  });
});

describe('moneyAmountIsCurrencyType', () => {
  it('is true when the amount carries the given currency', () => {
    expect(moneyAmountIsCurrencyType(ZeroBtcMoneyAmount, WalletCurrency.Btc)).toBe(true);
  });

  it('is false when the amount carries another currency', () => {
    expect(moneyAmountIsCurrencyType(ZeroBtcMoneyAmount, WalletCurrency.Usd)).toBe(false);
    expect(moneyAmountIsCurrencyType(ZeroUsdMoneyAmount, DisplayCurrency)).toBe(false);
  });
});

describe('toBtcMoneyAmount', () => {
  it('wraps a number as a BTC amount', () => {
    expect(toBtcMoneyAmount(1234)).toEqual({
      amount: 1234,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    });
  });

  it('keeps a negative number as is', () => {
    expect(toBtcMoneyAmount(-5).amount).toBe(-5);
  });

  it('turns an undefined amount into NaN', () => {
    expect(toBtcMoneyAmount(undefined)).toEqual({
      amount: NaN,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    });
  });
});

describe('toUsdMoneyAmount', () => {
  it('wraps a number as a USD amount', () => {
    expect(toUsdMoneyAmount(99)).toEqual({
      amount: 99,
      currency: WalletCurrency.Usd,
      currencyCode: 'USD',
    });
  });

  it('turns an undefined amount into NaN', () => {
    expect(toUsdMoneyAmount(undefined)).toEqual({
      amount: NaN,
      currency: WalletCurrency.Usd,
      currencyCode: 'USD',
    });
  });
});

describe('toWalletAmount', () => {
  it('uses the currency as its own currency code', () => {
    expect(toWalletAmount({ amount: 42, currency: WalletCurrency.Usd })).toEqual({
      amount: 42,
      currency: WalletCurrency.Usd,
      currencyCode: WalletCurrency.Usd,
    });
  });

  it('keeps the sign of the amount', () => {
    expect(toWalletAmount({ amount: -42, currency: WalletCurrency.Btc }).amount).toBe(-42);
  });

  it('turns an undefined amount into NaN', () => {
    expect(toWalletAmount({ amount: undefined, currency: WalletCurrency.Btc })).toEqual({
      amount: NaN,
      currency: WalletCurrency.Btc,
      currencyCode: WalletCurrency.Btc,
    });
  });
});

describe('toDisplayAmount', () => {
  it('wraps a number as a display amount in the given currency code', () => {
    expect(toDisplayAmount({ amount: 1050, currencyCode: 'EUR' })).toEqual({
      amount: 1050,
      currency: DisplayCurrency,
      currencyCode: 'EUR',
    });
  });

  it('turns an undefined amount into NaN', () => {
    expect(toDisplayAmount({ amount: undefined, currencyCode: 'JPY' })).toEqual({
      amount: NaN,
      currency: DisplayCurrency,
      currencyCode: 'JPY',
    });
  });
});

describe('createToDisplayAmount', () => {
  it('returns a converter bound to the currency code', () => {
    const toEur = createToDisplayAmount('EUR');

    expect(toEur(7)).toEqual({
      amount: 7,
      currency: DisplayCurrency,
      currencyCode: 'EUR',
    });
    expect(toEur(undefined)).toEqual({
      amount: NaN,
      currency: DisplayCurrency,
      currencyCode: 'EUR',
    });
  });
});

describe('comparisons', () => {
  const one = toBtcMoneyAmount(1);
  const two = toBtcMoneyAmount(2);

  it('lessThanOrEqualTo is true below and at the bound, false above', () => {
    expect(lessThanOrEqualTo({ value: one, lessThanOrEqualTo: two })).toBe(true);
    expect(lessThanOrEqualTo({ value: two, lessThanOrEqualTo: two })).toBe(true);
    expect(lessThanOrEqualTo({ value: two, lessThanOrEqualTo: one })).toBe(false);
  });

  it('lessThan is true only strictly below', () => {
    expect(lessThan({ value: one, lessThan: two })).toBe(true);
    expect(lessThan({ value: two, lessThan: two })).toBe(false);
  });

  it('greaterThan is true only strictly above', () => {
    expect(greaterThan({ value: two, greaterThan: one })).toBe(true);
    expect(greaterThan({ value: two, greaterThan: two })).toBe(false);
  });

  it('greaterThanOrEqualTo is true above and at the bound, false below', () => {
    expect(greaterThanOrEqualTo({ value: two, greaterThanOrEqualTo: one })).toBe(true);
    expect(greaterThanOrEqualTo({ value: two, greaterThanOrEqualTo: two })).toBe(true);
    expect(greaterThanOrEqualTo({ value: one, greaterThanOrEqualTo: two })).toBe(false);
  });

  it('treats a NaN amount as neither smaller nor greater', () => {
    const unknown = toBtcMoneyAmount(undefined);

    expect(lessThanOrEqualTo({ value: unknown, lessThanOrEqualTo: two })).toBe(false);
    expect(greaterThanOrEqualTo({ value: unknown, greaterThanOrEqualTo: one })).toBe(false);
  });
});

describe('arithmetic', () => {
  it("adds two amounts, keeping the first one's currency", () => {
    expect(addMoneyAmounts({ a: toUsdMoneyAmount(150), b: toUsdMoneyAmount(25) })).toEqual({
      amount: 175,
      currency: WalletCurrency.Usd,
      currencyCode: 'USD',
    });
  });

  it("adds amounts of different display codes using the first one's code", () => {
    const result = addMoneyAmounts({
      a: toDisplayAmount({ amount: 1, currencyCode: 'EUR' }),
      b: toDisplayAmount({ amount: 2, currencyCode: 'GBP' }),
    });

    expect(result).toEqual({ amount: 3, currency: DisplayCurrency, currencyCode: 'EUR' });
  });

  it('subtracts the second amount from the first', () => {
    expect(subtractMoneyAmounts({ a: toBtcMoneyAmount(100), b: toBtcMoneyAmount(130) })).toEqual({
      amount: -30,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    });
  });

  it('multiplies an amount without rounding', () => {
    expect(multiplyMoneyAmounts({ value: toBtcMoneyAmount(3), multiplier: 0.5 })).toEqual({
      amount: 1.5,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    });
  });
});

describe('isNonZeroMoneyAmount', () => {
  it('is false for undefined', () => {
    expect(isNonZeroMoneyAmount(undefined)).toBe(false);
  });

  it('is false for a zero amount', () => {
    expect(isNonZeroMoneyAmount(ZeroUsdMoneyAmount)).toBe(false);
  });

  it('is true for positive and negative amounts', () => {
    expect(isNonZeroMoneyAmount(toBtcMoneyAmount(1))).toBe(true);
    expect(isNonZeroMoneyAmount(toBtcMoneyAmount(-1))).toBe(true);
  });

  it('is true for a NaN amount', () => {
    expect(isNonZeroMoneyAmount(toBtcMoneyAmount(undefined))).toBe(true);
  });
});

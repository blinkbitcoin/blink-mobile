import { WalletCurrency } from '@app/graphql/generated';
import { buildConvertParams } from '@app/screens/conversion-flow/build-convert-params';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import { ConvertDirection } from '@app/types/payment';

const fakeConvert = jest.fn(
  <T extends WalletOrDisplayCurrency>(
    moneyAmount: MoneyAmount<WalletOrDisplayCurrency>,
    toCurrency: T,
  ): MoneyAmount<T> => ({
    amount: moneyAmount.amount * 2,
    currency: toCurrency,
    currencyCode: toCurrency,
  }),
);

describe('buildConvertParams', () => {
  beforeEach(() => fakeConvert.mockClear());

  it('converts a BTC amount into USD and marks the direction as BTC to USD', () => {
    const fromAmount: MoneyAmount<WalletCurrency> = {
      amount: 1000,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    };

    const params = buildConvertParams(fromAmount, WalletCurrency.Btc, fakeConvert);

    expect(fakeConvert).toHaveBeenCalledWith(fromAmount, WalletCurrency.Usd);
    expect(params).toEqual({
      fromAmount,
      toAmount: { amount: 2000, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      direction: ConvertDirection.BtcToUsd,
    });
    expect(params.fromAmount).toBe(fromAmount);
  });

  it('converts a USD amount into BTC and marks the direction as USD to BTC', () => {
    const fromAmount: MoneyAmount<WalletCurrency> = {
      amount: 50,
      currency: WalletCurrency.Usd,
      currencyCode: 'USD',
    };

    const params = buildConvertParams(fromAmount, WalletCurrency.Usd, fakeConvert);

    expect(fakeConvert).toHaveBeenCalledWith(fromAmount, WalletCurrency.Btc);
    expect(params).toEqual({
      fromAmount,
      toAmount: { amount: 100, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      direction: ConvertDirection.UsdToBtc,
    });
  });
});

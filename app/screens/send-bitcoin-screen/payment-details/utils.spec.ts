import { WalletCurrency } from '@app/graphql/generated';
import {
  AmountInvalidReason,
  type ConvertMoneyAmount,
  LimitType,
  type PaymentDetail,
} from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import { isValidAmount } from '@app/screens/send-bitcoin-screen/payment-details/utils';
import {
  type MoneyAmount,
  toBtcMoneyAmount,
  toUsdMoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import { PaymentType } from '@blinkbitcoin/blink-client';

// 1 sat converts to 1 cent, which keeps the limit arithmetic readable
const convertMoneyAmount = jest.fn(((amount, currency) => ({
  amount: amount.amount,
  currency,
  currencyCode: currency,
})) as ConvertMoneyAmount);

const detail = ({
  settlementAmount,
  paymentType = PaymentType.Lightning,
  unitOfAccountAmount = settlementAmount,
}: {
  settlementAmount: MoneyAmount<WalletOrDisplayCurrency>;
  paymentType?: PaymentType;
  unitOfAccountAmount?: MoneyAmount<WalletOrDisplayCurrency>;
}) =>
  ({
    settlementAmount,
    unitOfAccountAmount,
    paymentType,
    convertMoneyAmount,
  }) as unknown as PaymentDetail<WalletCurrency>;

const limit = (remainingLimit?: number | null) => ({
  __typename: 'OneDayAccountLimit' as const,
  totalLimit: 100000,
  remainingLimit,
});

const balances = {
  btcWalletAmount: toBtcMoneyAmount(10000),
  usdWalletAmount: toUsdMoneyAmount(5000),
};

describe('isValidAmount', () => {
  beforeEach(() => convertMoneyAmount.mockClear());

  it('reports no amount when there is no payment detail', () => {
    expect(isValidAmount({ ...balances })).toEqual({
      validAmount: false,
      invalidReason: AmountInvalidReason.NoAmount,
    });
  });

  it('reports no amount for a zero settlement', () => {
    expect(
      isValidAmount({
        ...balances,
        paymentDetail: detail({ settlementAmount: toBtcMoneyAmount(0) }),
      }),
    ).toEqual({ validAmount: false, invalidReason: AmountInvalidReason.NoAmount });
  });

  it('reports the btc balance when a btc settlement exceeds it', () => {
    expect(
      isValidAmount({
        ...balances,
        paymentDetail: detail({ settlementAmount: toBtcMoneyAmount(10001) }),
      }),
    ).toEqual({
      validAmount: false,
      invalidReason: AmountInvalidReason.InsufficientBalance,
      balance: balances.btcWalletAmount,
    });
  });

  it('reports the usd balance when a usd settlement exceeds it', () => {
    expect(
      isValidAmount({
        ...balances,
        paymentDetail: detail({ settlementAmount: toUsdMoneyAmount(5001) }),
      }),
    ).toEqual({
      validAmount: false,
      invalidReason: AmountInvalidReason.InsufficientBalance,
      balance: balances.usdWalletAmount,
    });
  });

  it('accepts a settlement equal to the balance when there are no limits', () => {
    expect(
      isValidAmount({
        ...balances,
        paymentDetail: detail({ settlementAmount: toUsdMoneyAmount(5000) }),
      }),
    ).toEqual({ validAmount: true });
    expect(
      isValidAmount({
        ...balances,
        paymentDetail: detail({
          settlementAmount: toBtcMoneyAmount(10000),
          paymentType: PaymentType.Intraledger,
        }),
      }),
    ).toEqual({ validAmount: true });
  });

  it('converts the unit of account amount to usd to check limits', () => {
    const unitOfAccountAmount = toBtcMoneyAmount(300);
    isValidAmount({
      ...balances,
      paymentDetail: detail({
        settlementAmount: toBtcMoneyAmount(300),
        unitOfAccountAmount,
      }),
    });
    expect(convertMoneyAmount).toHaveBeenCalledWith(unitOfAccountAmount, WalletCurrency.Usd);
  });

  describe('withdrawal limits for non-intraledger payments', () => {
    const paymentDetail = detail({
      settlementAmount: toBtcMoneyAmount(500),
      paymentType: PaymentType.Onchain,
    });

    it('reports the first limit the amount exceeds', () => {
      expect(
        isValidAmount({
          ...balances,
          paymentDetail,
          withdrawalLimits: [limit(1000), limit(400), limit(100)],
          intraledgerLimits: [limit(1)],
        }),
      ).toEqual({
        validAmount: false,
        invalidReason: AmountInvalidReason.InsufficientLimit,
        remainingLimit: toUsdMoneyAmount(400),
        limitType: LimitType.Withdrawal,
      });
    });

    it('accepts an amount within every limit and skips limits with no remaining value', () => {
      expect(
        isValidAmount({
          ...balances,
          paymentDetail,
          withdrawalLimits: [limit(500), limit(null), limit(undefined)],
        }),
      ).toEqual({ validAmount: true });
    });

    it('ignores a remaining limit of zero', () => {
      // Looks off: a zero remaining limit is falsy, so it is skipped instead of blocking the payment.
      expect(isValidAmount({ ...balances, paymentDetail, withdrawalLimits: [limit(0)] })).toEqual({
        validAmount: true,
      });
    });
  });

  describe('intraledger limits for intraledger payments', () => {
    const paymentDetail = detail({
      settlementAmount: toUsdMoneyAmount(500),
      paymentType: PaymentType.Intraledger,
    });

    it('reports the first limit the amount exceeds', () => {
      expect(
        isValidAmount({
          ...balances,
          paymentDetail,
          intraledgerLimits: [limit(null), limit(499)],
          withdrawalLimits: [limit(1)],
        }),
      ).toEqual({
        validAmount: false,
        invalidReason: AmountInvalidReason.InsufficientLimit,
        remainingLimit: toUsdMoneyAmount(499),
        limitType: LimitType.Intraledger,
      });
    });

    it('accepts an amount within the limits', () => {
      expect(
        isValidAmount({
          ...balances,
          paymentDetail,
          intraledgerLimits: [limit(500)],
          withdrawalLimits: [limit(1)],
        }),
      ).toEqual({ validAmount: true });
    });

    it('ignores a remaining limit of zero', () => {
      // Looks off: a zero remaining limit is falsy, so it is skipped instead of blocking the payment.
      expect(isValidAmount({ ...balances, paymentDetail, intraledgerLimits: [limit(0)] })).toEqual({
        validAmount: true,
      });
    });
  });
});

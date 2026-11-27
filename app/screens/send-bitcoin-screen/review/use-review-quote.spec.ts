import { WalletCurrency } from '@app/graphql/generated';
import type { PaymentDetail } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import { createNoAmountOnchainPaymentDetails } from '@app/screens/send-bitcoin-screen/payment-details/onchain';
import { useReviewQuote } from '@app/screens/send-bitcoin-screen/review/use-review-quote';
import type { FeeType } from '@app/screens/send-bitcoin-screen/use-fee';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { renderHook } from '@testing-library/react-native';

import {
  btcSendingWalletDescriptor,
  convertMoneyAmountMock,
} from '../../../../__tests__/payment-details/helpers';

const mockUseFee = jest.fn<FeeType, [unknown]>();
jest.mock('@app/screens/send-bitcoin-screen/use-fee', () => ({
  __esModule: true,
  default: (getFee: unknown) => mockUseFee(getFee),
}));

const getFee = jest.fn();
const settlementAmount = toBtcMoneyAmount(1000);

/** Converts sats to cents at 1:2, so a fee converted into the settlement currency is
 *  told apart from one used as it came. */
const convertMoneyAmount = jest.fn((amount, currency) =>
  currency === WalletCurrency.Btc && amount.currency === WalletCurrency.Usd
    ? toBtcMoneyAmount(amount.amount * 2)
    : amount,
);

const detail = (isFeeIncluded?: boolean) =>
  ({
    getFee,
    settlementAmount,
    convertMoneyAmount,
    isFeeIncluded,
  }) as unknown as PaymentDetail<WalletCurrency>;

const run = async (isFeeIncluded?: boolean) =>
  (await renderHook(() => useReviewQuote(detail(isFeeIncluded)))).result.current;

describe('useReviewQuote', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("quotes the fee from the payment's own getFee", async () => {
    mockUseFee.mockReturnValue({ status: 'loading' });

    const { fee } = await run();

    expect(mockUseFee).toHaveBeenCalledWith(getFee);
    expect(fee).toEqual({ status: 'loading' });
  });

  it('leads with the amount, never waiting, when the fee is on top of it', async () => {
    mockUseFee.mockReturnValue({ status: 'set', amount: toBtcMoneyAmount(50) });

    expect(await run()).toMatchObject({
      recipientAmount: settlementAmount,
      isAwaitingIncludedFee: false,
    });
  });

  it('waits for the quote when the fee comes out of the amount', async () => {
    mockUseFee.mockReturnValue({ status: 'loading' });

    expect(await run(true)).toMatchObject({
      recipientAmount: settlementAmount,
      isAwaitingIncludedFee: true,
    });
  });

  it('still waits when the quote for an included fee failed', async () => {
    mockUseFee.mockReturnValue({ status: 'error' });

    expect((await run(true)).isAwaitingIncludedFee).toBe(true);
  });

  it('leads with the amount less the fee, in the settlement currency, once quoted', async () => {
    mockUseFee.mockReturnValue({ status: 'set', amount: toUsdMoneyAmount(50) });

    const { recipientAmount, isAwaitingIncludedFee } = await run(true);

    expect(convertMoneyAmount).toHaveBeenCalledWith(toUsdMoneyAmount(50), WalletCurrency.Btc);
    expect(recipientAmount).toMatchObject({ amount: 900, currency: WalletCurrency.Btc });
    expect(isAwaitingIncludedFee).toBe(false);
  });

  it('holds the send, and shows nothing below zero, when the fee would take the whole amount', async () => {
    mockUseFee.mockReturnValue({ status: 'set', amount: toBtcMoneyAmount(1200) });

    const { recipientAmount, isFeeOverAmount } = await run(true);

    expect(recipientAmount).toMatchObject({ amount: 0, currency: WalletCurrency.Btc });
    expect(isFeeOverAmount).toBe(true);
  });

  it('never holds the send for a fee that leaves something, or one paid on top', async () => {
    mockUseFee.mockReturnValue({ status: 'set', amount: toBtcMoneyAmount(999) });
    expect((await run(true)).isFeeOverAmount).toBe(false);

    mockUseFee.mockReturnValue({ status: 'set', amount: toBtcMoneyAmount(5000) });
    expect((await run()).isFeeOverAmount).toBe(false);
  });

  /** The real send-all detail, not one with `isFeeIncluded` handed in, so a factory that
   *  stops declaring it shows up here as the gross balance on review. */
  describe('a custodial on-chain send-all', () => {
    const balance = toBtcMoneyAmount(10_000);

    const sendAll = () => {
      const noAmount = createNoAmountOnchainPaymentDetails<WalletCurrency>({
        address: 'bc1qsendall',
        convertMoneyAmount: convertMoneyAmountMock,
        sendingWalletDescriptor: btcSendingWalletDescriptor,
        unitOfAccountAmount: toBtcMoneyAmount(0),
      });
      if (!noAmount.canSetAmount) throw new Error('Amount is unable to be set');
      return noAmount.setAmount(balance, true);
    };

    const runSendAll = async () =>
      (await renderHook(() => useReviewQuote(sendAll()))).result.current;

    it('leads with the balance less the fee once quoted', async () => {
      mockUseFee.mockReturnValue({ status: 'set', amount: toBtcMoneyAmount(300) });

      expect(await runSendAll()).toMatchObject({
        recipientAmount: { amount: 9_700, currency: WalletCurrency.Btc },
        isAwaitingIncludedFee: false,
        isFeeOverAmount: false,
      });
    });

    it('waits for the quote before anything is sent', async () => {
      mockUseFee.mockReturnValue({ status: 'loading' });

      expect((await runSendAll()).isAwaitingIncludedFee).toBe(true);
    });

    it('holds the send when the fee would take the whole balance', async () => {
      mockUseFee.mockReturnValue({ status: 'set', amount: balance });

      expect(await runSendAll()).toMatchObject({
        recipientAmount: { amount: 0, currency: WalletCurrency.Btc },
        isFeeOverAmount: true,
      });
    });
  });
});

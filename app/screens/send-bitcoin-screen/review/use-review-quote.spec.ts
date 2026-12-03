import { WalletCurrency } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { PaymentDetail } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import { createNoAmountOnchainPaymentDetails } from '@app/screens/send-bitcoin-screen/payment-details/onchain';
import { useReviewQuote } from '@app/screens/send-bitcoin-screen/review/use-review-quote';
import type { FeeType } from '@app/screens/send-bitcoin-screen/use-fee';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import {
  btcSendingWalletDescriptor,
  convertMoneyAmountMock,
} from '../../../../__tests__/payment-details/helpers';

const mockUseFee = jest.fn<FeeType, [unknown, number | undefined]>();
jest.mock('@app/screens/send-bitcoin-screen/use-fee', () => ({
  __esModule: true,
  default: (getFee: unknown, quoteRound?: number) => mockUseFee(getFee, quoteRound),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

loadLocale('en');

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

    expect(mockUseFee).toHaveBeenCalledWith(getFee, 0);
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

  /** blink-wip#2048 E4: a send-all whose quote moved since review sent nothing. */
  it('quotes again on requote, with a toast asking the sender to look', async () => {
    mockUseFee.mockReturnValue({ status: 'loading' });
    const { result } = await renderHook(() => useReviewQuote(detail(true)));

    await act(() => result.current.requote());

    expect(mockUseFee).toHaveBeenLastCalledWith(getFee, 1);
    expect(mockToastShow).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }));
    expect(result.current.requoteCount).toBe(1);
  });

  /** blink-wip#2426 R5: a dollar send's sheet tells the sender, so no toast on top. */
  it('quotes again without a toast when the screen tells the sender itself', async () => {
    mockUseFee.mockReturnValue({ status: 'loading' });
    const { result } = await renderHook(() => useReviewQuote(detail(true)));

    await act(() => result.current.requote({ quiet: true }));

    expect(mockUseFee).toHaveBeenLastCalledWith(getFee, 1);
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(result.current.requoteCount).toBe(1);
  });

  /** blink-wip#2048 SA8: core's quote names what the recipient gets. */
  it('leads with the quoted amount when the quote names it', async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: toBtcMoneyAmount(80),
      quotedAmount: toBtcMoneyAmount(9_900),
    });

    expect(await run(true)).toMatchObject({
      recipientAmount: { amount: 9_900, currency: WalletCurrency.Btc },
      isFeeOverAmount: false,
    });
  });

  it('keeps the last quoted amount while a requote loads, not the amount slid to', async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: toBtcMoneyAmount(80),
      quotedAmount: toBtcMoneyAmount(900),
    });
    const { result, rerender } = await renderHook(() => useReviewQuote(detail(true)));
    expect(result.current.recipientAmount).toMatchObject({ amount: 900 });

    mockUseFee.mockReturnValue({ status: 'loading' });
    await act(() => result.current.requote({ reason: 'balance' }));
    await rerender({});

    expect(result.current.recipientAmount).toMatchObject({
      amount: 900,
      currency: WalletCurrency.Btc,
    });
    expect(result.current.isAwaitingIncludedFee).toBe(true);

    mockUseFee.mockReturnValue({
      status: 'set',
      amount: toBtcMoneyAmount(90),
      quotedAmount: toBtcMoneyAmount(950),
    });
    await rerender({});

    expect(result.current.recipientAmount).toMatchObject({ amount: 950 });
  });

  it('leads with the amount slid to while the first quote loads', async () => {
    mockUseFee.mockReturnValue({ status: 'loading' });

    expect((await run(true)).recipientAmount).toBe(settlementAmount);
  });

  it.each([
    ['balance', 'balanceUpdated'],
    ['fee', 'feeUpdated'],
    ['price', 'priceUpdated'],
  ] as const)('says the %s moved when the quote is asked again', async (reason, key) => {
    mockUseFee.mockReturnValue({ status: 'loading' });
    const { result } = await renderHook(() => useReviewQuote(detail(true)));

    await act(() => result.current.requote({ reason }));

    const { message } = mockToastShow.mock.calls[0][0];
    expect(message(i18nObject('en'))).toBe(i18nObject('en').SendBitcoinConfirmationScreen[key]());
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

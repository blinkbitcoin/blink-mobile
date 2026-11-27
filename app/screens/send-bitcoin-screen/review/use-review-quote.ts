import type { WalletCurrency } from '@app/graphql/generated';
import { subtractMoneyAmounts } from '@app/types/amounts';

import type { PaymentDetail } from '../payment-details/index.types';
import useFee from '../use-fee';

/**
 * The quote review stands on.
 *
 * When the fee comes out of the amount, the recipient gets the amount less the fee, so
 * that is the amount review leads with, and nothing is sent until the fee is quoted. The
 * custodial on-chain send-all sets `isFeeIncluded`, since its mutation pays the fee out of
 * the balance. Whether any other payment takes its fee out of the amount is left to the
 * senior dev (blink-wip#1134, logic rule).
 */
export const useReviewQuote = (paymentDetail: PaymentDetail<WalletCurrency>) => {
  const fee = useFee(paymentDetail.getFee);

  const { settlementAmount, isFeeIncluded, convertMoneyAmount } = paymentDetail;
  const lessFee =
    isFeeIncluded && fee.status === 'set'
      ? subtractMoneyAmounts({
          a: settlementAmount,
          b: convertMoneyAmount(fee.amount, settlementAmount.currency),
        })
      : undefined;
  /** A fee that would take the whole amount leaves the recipient nothing: no send, and
   *  never a negative amount on review. */
  const isFeeOverAmount = lessFee !== undefined && lessFee.amount <= 0;
  const recipientAmount = lessFee
    ? { ...lessFee, amount: Math.max(lessFee.amount, 0) }
    : settlementAmount;

  return {
    fee,
    recipientAmount,
    isAwaitingIncludedFee: Boolean(isFeeIncluded) && fee.status !== 'set',
    isFeeOverAmount,
  };
};

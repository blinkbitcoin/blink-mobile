import { WalletCurrency } from '@app/graphql/generated';
import { receiptContentOf } from '@app/screens/transaction-detail-screen/transaction-receipt-content';
import { toTransactionFragment } from '@app/self-custodial/mappers/to-transaction-fragment';
import {
  type NormalizedTransaction,
  PaymentType,
  TransactionDirection,
  TransactionStatus,
} from '@app/types/transaction';
import { AccountType } from '@app/types/wallet';

const INVOICE = 'lnbcrt10u1p5example000self000custodial000invoice000that000is000long000enough';

const lightning = (direction: TransactionDirection): NormalizedTransaction => ({
  id: 'sc-1',
  amount: {
    amount: 1000,
    currency: WalletCurrency.Btc,
    currencyCode: WalletCurrency.Btc,
  },
  direction,
  status: TransactionStatus.Completed,
  timestamp: 1700000000,
  paymentType: PaymentType.Lightning,
  sourceAccountType: AccountType.SelfCustodial,
  paymentHash: 'lnhash',
  invoice: INVOICE,
});

/** The receipt of a self-custodial payment, built as the screen builds it. */
const receiptOf = (direction: TransactionDirection) => {
  const fragment = toTransactionFragment(lightning(direction));
  return receiptContentOf({
    isReceive: direction === TransactionDirection.Receive,
    initiationVia: fragment.initiationVia,
    settlementVia: fragment.settlementVia,
    counterParty: '',
    displayAmount: '$1.00',
    createdAt: fragment.createdAt,
  });
};

// A self-custodial Lightning payment carries its invoice, so its receipt names it in
// both directions, as custodial does. On a receive it is the invoice the payer paid,
// so the shared receipt matches the payer's own (blink-wip#1872, Share). The content
// keeps it whole; Receipt cuts it.
describe('self-custodial Lightning receipt', () => {
  it('shows the invoice the payer paid on a receive', () => {
    const receipt = receiptOf(TransactionDirection.Receive);

    expect(receipt.paidTo).toBe(INVOICE);
    expect(receipt.counterParty).toBeUndefined();
  });

  it('shows the invoice paid on a send', () => {
    expect(receiptOf(TransactionDirection.Send).counterParty).toBe(INVOICE);
  });
});

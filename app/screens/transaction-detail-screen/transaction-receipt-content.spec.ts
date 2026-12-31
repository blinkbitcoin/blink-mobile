import { TxStatus } from '@app/graphql/generated';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import { PaymentType } from '@app/types/transaction';
import { PaymentType as ReceiptPaymentType } from '@blinkbitcoin/blink-client';

import {
  canShareReceipt,
  messageOf,
  receiptContentOf,
  shareUnavailableMessage,
  showsMessage,
} from './transaction-receipt-content';

const LONG_INVOICE = `lnbc${'1'.repeat(60)}end`;

const base = {
  isReceive: false,
  counterParty: 'alice',
  displayAmount: '$1.00',
  secondaryAmount: '1,000 SAT',
  createdAt: 1_700_000_000,
  settlementVia: { __typename: 'SettlementViaIntraLedger' as const },
};

describe('messageOf', () => {
  it('trims the message and leaves a missing one empty', () => {
    expect(messageOf('  thanks  ')).toBe('thanks');
    expect(messageOf(null)).toBe('');
    expect(messageOf(undefined)).toBe('');
  });
});

describe('showsMessage', () => {
  it('hides the message on on-chain payments only', () => {
    expect(showsMessage({ __typename: 'SettlementViaOnChain' })).toBe(false);
    expect(showsMessage({ __typename: 'SettlementViaLn' })).toBe(true);
    expect(showsMessage({ __typename: 'SettlementViaIntraLedger' })).toBe(true);
  });
});

describe('canShareReceipt', () => {
  it('shares settled payments only', () => {
    expect(canShareReceipt(TxStatus.Success)).toBe(true);
    expect(canShareReceipt(TxStatus.Pending)).toBe(false);
    expect(canShareReceipt(TxStatus.Failure)).toBe(false);
    expect(canShareReceipt(undefined)).toBe(false);
  });
});

describe('shareUnavailableMessage', () => {
  const translations = {
    TransactionDetailScreen: {
      failedToSettle: () => 'failed',
      stillPending: () => 'pending',
    },
  } as unknown as TranslationFunctions;

  it('says a failed payment never settles and any other is still pending', () => {
    expect(shareUnavailableMessage(TxStatus.Failure)(translations)).toBe('failed');
    expect(shareUnavailableMessage(TxStatus.Pending)(translations)).toBe('pending');
  });
});

describe('receiptContentOf', () => {
  it('names the username and intraledger on an intraledger payment', () => {
    const content = receiptContentOf({ ...base, memo: ' lunch ' });

    expect(content).toEqual({
      isReceive: false,
      currencyAmount: '$1.00',
      satAmount: '1,000 SAT',
      currencyFeeAmount: undefined,
      satFeeAmount: undefined,
      counterParty: 'alice',
      paidTo: undefined,
      createdAt: 1_700_000_000,
      paymentType: ReceiptPaymentType.Intraledger,
      message: 'lunch',
    });
  });

  it('shows the sat fee only next to a fee', () => {
    expect(receiptContentOf({ ...base, secondaryFeeAmount: '5 SAT' }).satFeeAmount).toBe(undefined);
    expect(
      receiptContentOf({ ...base, feeAmount: '$0.01', secondaryFeeAmount: '5 SAT' }).satFeeAmount,
    ).toBe('5 SAT');
  });

  it('puts the on-chain address first and leaves the message out', () => {
    const content = receiptContentOf({
      ...base,
      initiationVia: { __typename: 'InitiationViaOnChain', address: 'bc1qshort' },
      settlementVia: { __typename: 'SettlementViaOnChain' },
      memo: 'sent with the payment',
    });

    expect(content.counterParty).toBe('bc1qshort');
    expect(content.paymentType).toBe(ReceiptPaymentType.Onchain);
    expect(content.message).toBeUndefined();
  });

  // The receipt cuts a long invoice itself, so the content keeps it whole for the copy
  it('keeps the invoice a receive was paid to, whole, apart from the payer', () => {
    const content = receiptContentOf({
      ...base,
      isReceive: true,
      counterParty: '',
      initiationVia: { __typename: 'InitiationViaLn', paymentRequest: LONG_INVOICE },
      settlementVia: { __typename: 'SettlementViaLn' },
    });

    expect(content.paidTo).toBe(LONG_INVOICE);
    expect(content.counterParty).toBeUndefined();
    expect(content.paymentType).toBe(ReceiptPaymentType.Lightning);
    expect(content.message).toBeUndefined();
  });

  it('falls back to the username when the initiation has no address or invoice', () => {
    const content = receiptContentOf({
      ...base,
      initiationVia: { __typename: 'InitiationViaLn', paymentRequest: '' },
      settlementVia: { __typename: 'SettlementViaLn' },
    });

    expect(content.counterParty).toBe('alice');
  });

  it('names a self-custodial Spark payment Spark', () => {
    const content = receiptContentOf({
      ...base,
      settlementVia: { __typename: 'SettlementViaLn' },
      selfCustodialPaymentType: PaymentType.Spark,
    });

    expect(content.paymentType).toBe(PaymentType.Spark);
  });
});

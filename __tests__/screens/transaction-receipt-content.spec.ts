import {
  canShareReceipt,
  messageOf,
  receiptContentOf,
  shareUnavailableMessage,
  showsMessage,
} from '@app/screens/transaction-detail-screen/transaction-receipt-content';
import { PaymentType } from '@app/types/transaction';
import { PaymentType as ReceiptPaymentType } from '@blinkbitcoin/blink-client';

// Under the 50-character cut, so the address stays whole
const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
const INVOICE = 'lnbc10u1p0example000payment000request000string000that000is000long000enough';

const onChain = { __typename: 'SettlementViaOnChain' } as never;
const lightning = { __typename: 'SettlementViaLn' } as never;
const intraLedger = { __typename: 'SettlementViaIntraLedger' } as never;

const base = {
  displayAmount: '$1.00',
  secondaryAmount: '1,000 SAT',
  feeAmount: '$0.01',
  secondaryFeeAmount: '10 SAT',
  createdAt: 1721800000,
  counterParty: '',
  memo: null,
};

describe('messageOf', () => {
  it('is the memo, trimmed', async () => {
    expect(messageOf('  Coffee  ')).toBe('Coffee');
  });

  it('is empty without a memo, never a stand-in', async () => {
    expect(messageOf(null)).toBe('');
    expect(messageOf(undefined)).toBe('');
    expect(messageOf('   ')).toBe('');
  });
});

describe('showsMessage', () => {
  it('is false only on chain', async () => {
    expect(showsMessage(onChain)).toBe(false);
    expect(showsMessage(lightning)).toBe(true);
    expect(showsMessage(intraLedger)).toBe(true);
  });
});

describe('canShareReceipt', () => {
  it('is true only for a settled payment', async () => {
    expect(canShareReceipt('SUCCESS')).toBe(true);
    expect(canShareReceipt('PENDING')).toBe(false);
    expect(canShareReceipt('FAILURE')).toBe(false);
    expect(canShareReceipt(undefined)).toBe(false);
  });
});

describe('shareUnavailableMessage', () => {
  const translations = {
    TransactionDetailScreen: {
      stillPending: () => 'Transaction is still pending',
      failedToSettle: () => 'This transaction has failed to settle',
    },
  } as never;

  it('says a failed payment failed to settle', async () => {
    expect(shareUnavailableMessage('FAILURE')(translations)).toBe(
      'This transaction has failed to settle',
    );
  });

  it('says any other unsettled payment is still pending', async () => {
    expect(shareUnavailableMessage('PENDING')(translations)).toBe('Transaction is still pending');
  });
});

describe('receiptContentOf', () => {
  // A send goes to what it paid; a receive keeps what the payer paid, so a receive's
  // receipt matches the one the payer holds, and names the payer only by username.
  describe('other side', () => {
    const onChainVia = { __typename: 'InitiationViaOnChain', address: ADDRESS } as never;
    const lightningVia = { __typename: 'InitiationViaLn', paymentRequest: INVOICE } as never;
    const cases: [string, Parameters<typeof receiptContentOf>[0], object][] = [
      [
        'on-chain send: to the address paid',
        { ...base, isReceive: false, settlementVia: onChain, initiationVia: onChainVia },
        { counterParty: ADDRESS, paidTo: undefined },
      ],
      [
        'on-chain receive: the address the payer paid, no payer',
        { ...base, isReceive: true, settlementVia: onChain, initiationVia: onChainVia },
        { counterParty: undefined, paidTo: ADDRESS },
      ],
      [
        'Lightning send: to the invoice paid, whole',
        { ...base, isReceive: false, settlementVia: lightning, initiationVia: lightningVia },
        { counterParty: INVOICE, paidTo: undefined },
      ],
      [
        'Lightning receive: the invoice the payer paid, whole, no payer',
        { ...base, isReceive: true, settlementVia: lightning, initiationVia: lightningVia },
        { counterParty: undefined, paidTo: INVOICE },
      ],
      [
        'intraledger receive: from the username',
        {
          ...base,
          isReceive: true,
          counterParty: 'alice',
          settlementVia: intraLedger,
          initiationVia: { __typename: 'InitiationViaIntraLedger' } as never,
        },
        { counterParty: 'alice', paidTo: undefined },
      ],
      [
        'nothing known: neither',
        { ...base, isReceive: true, settlementVia: lightning, initiationVia: null },
        { counterParty: undefined, paidTo: undefined },
      ],
    ];

    cases.forEach(([name, input, expected]) => {
      it(name, () => {
        const { counterParty, paidTo } = receiptContentOf(input);
        expect({ counterParty, paidTo }).toEqual(expected);
      });
    });
  });

  it('names the rail as the send receipt does', async () => {
    const typeOf = (settlementVia: never, selfCustodialPaymentType?: PaymentType): unknown =>
      receiptContentOf({
        ...base,
        isReceive: false,
        settlementVia,
        selfCustodialPaymentType,
      }).paymentType;

    expect(typeOf(onChain)).toBe(ReceiptPaymentType.Onchain);
    expect(typeOf(intraLedger)).toBe(ReceiptPaymentType.Intraledger);
    expect(typeOf(lightning)).toBe(ReceiptPaymentType.Lightning);
    expect(typeOf(lightning, PaymentType.Spark)).toBe(PaymentType.Spark);
  });

  it('carries the amounts unsigned, and both fee lines only with a fee', async () => {
    const withFee = receiptContentOf({
      ...base,
      isReceive: false,
      settlementVia: lightning,
    });
    expect(withFee).toMatchObject({
      currencyAmount: '$1.00',
      satAmount: '1,000 SAT',
      currencyFeeAmount: '$0.01',
      satFeeAmount: '10 SAT',
      createdAt: 1721800000,
    });

    const noFee = receiptContentOf({
      ...base,
      feeAmount: undefined,
      isReceive: true,
      settlementVia: lightning,
    });
    expect(noFee.currencyFeeAmount).toBeUndefined();
    expect(noFee.satFeeAmount).toBeUndefined();
  });

  it('puts only the real memo in Message', async () => {
    const content = (memo: string | null) =>
      receiptContentOf({ ...base, memo, isReceive: false, settlementVia: lightning }).message;

    expect(content('Coffee')).toBe('Coffee');
    expect(content(null)).toBeUndefined();
    expect(content('  ')).toBeUndefined();
  });

  it('leaves the memo off an on-chain receipt, as the screen leaves out its Message row', async () => {
    expect(
      receiptContentOf({
        ...base,
        memo: 'Rent',
        isReceive: false,
        settlementVia: onChain,
      }).message,
    ).toBeUndefined();
  });
});

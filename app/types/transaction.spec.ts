import {
  NO_TRANSACTIONS,
  PaymentType,
  TransactionDirection,
  TransactionStatus,
} from '@app/types/transaction';

describe('PaymentType', () => {
  it('holds the four payment rails', () => {
    expect(PaymentType).toEqual({
      Lightning: 'lightning',
      Onchain: 'onchain',
      Spark: 'spark',
      Conversion: 'conversion',
    });
  });
});

describe('TransactionDirection', () => {
  it('holds send and receive', () => {
    expect(TransactionDirection).toEqual({ Send: 'send', Receive: 'receive' });
  });
});

describe('TransactionStatus', () => {
  it('holds pending, completed and failed', () => {
    expect(TransactionStatus).toEqual({
      Pending: 'pending',
      Completed: 'completed',
      Failed: 'failed',
    });
  });
});

describe('NO_TRANSACTIONS', () => {
  it('is an empty list with one stable identity', async () => {
    expect(NO_TRANSACTIONS).toEqual([]);

    const again = (await import('@app/types/transaction')).NO_TRANSACTIONS;

    expect(again).toBe(NO_TRANSACTIONS);
  });
});

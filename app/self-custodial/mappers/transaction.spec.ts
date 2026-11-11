import { WalletCurrency } from '@app/graphql/generated';
import {
  extractMemo,
  hasConversion,
  isKnownPayment,
  mapCurrency,
  mapSelfCustodialTransaction,
  mapSelfCustodialTransactions,
} from '@app/self-custodial/mappers/transaction';
import { PaymentType, TransactionDirection, TransactionStatus } from '@app/types/transaction';
import { AccountType } from '@app/types/wallet';

const mockRecordError = jest.fn();
const mockRecordErrorOnce = jest.fn();
jest.mock('@app/self-custodial/logging', () => ({
  ...jest.requireActual('@app/self-custodial/logging'),
  recordErrorOnce: (...args: unknown[]) => mockRecordErrorOnce(...args),
}));

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (err: Error) => mockRecordError(err),
    log: jest.fn(),
  })),
);

jest.mock('@breeztech/breez-sdk-spark-react-native', () => {
  const instanceOf = (tag: string) => ({
    instanceOf: (obj: { tag?: string }) => obj?.tag === tag,
  });
  return {
    PaymentMethod: {
      Lightning: 0,
      Spark: 1,
      Token: 2,
      Deposit: 3,
      Withdraw: 4,
      Unknown: 5,
    },
    PaymentStatus: { Completed: 0, Pending: 1, Failed: 2 },
    PaymentType: { Send: 0, Receive: 1 },
    // eslint-disable-next-line camelcase
    PaymentDetails_Tags: {
      Spark: 'Spark',
      Token: 'Token',
      Lightning: 'Lightning',
      Withdraw: 'Withdraw',
      Deposit: 'Deposit',
    },
    PaymentDetails: {
      Lightning: instanceOf('Lightning'),
      Spark: instanceOf('Spark'),
      Token: instanceOf('Token'),
      Deposit: instanceOf('Deposit'),
      Withdraw: instanceOf('Withdraw'),
    },
  };
});

type TestPayment = Parameters<typeof mapSelfCustodialTransaction>[0];

const createPayment = (overrides: Record<string, unknown> = {}): TestPayment =>
  ({
    id: 'pay-1',
    paymentType: 0,
    status: 0,
    amount: BigInt(500),
    fees: BigInt(10),
    timestamp: BigInt(1700000000),
    method: 0,
    details: { tag: 'Lightning', inner: {} },
    ...overrides,
  }) as TestPayment;

describe('mapSelfCustodialTransaction', () => {
  it('maps a Lightning send payment', () => {
    const result = mapSelfCustodialTransaction(createPayment());

    expect(result.id).toBe('pay-1');
    expect(result.direction).toBe(TransactionDirection.Send);
    expect(result.status).toBe(TransactionStatus.Completed);
    expect(result.paymentType).toBe(PaymentType.Lightning);
    expect(result.timestamp).toBe(1700000000);
    expect(result.amount.amount).toBe(500);
    expect(result.amount.currency).toBe(WalletCurrency.Btc);
    expect(result.fee?.amount).toBe(10);
    expect(result.sourceAccountType).toBe(AccountType.SelfCustodial);
  });

  it('maps Receive direction', () => {
    const result = mapSelfCustodialTransaction(createPayment({ paymentType: 1 }));

    expect(result.direction).toBe(TransactionDirection.Receive);
  });

  it('maps Pending status', () => {
    const result = mapSelfCustodialTransaction(createPayment({ status: 1 }));

    expect(result.status).toBe(TransactionStatus.Pending);
  });

  it('maps Failed status', () => {
    const result = mapSelfCustodialTransaction(createPayment({ status: 2 }));

    expect(result.status).toBe(TransactionStatus.Failed);
  });

  it('maps Spark method', () => {
    const result = mapSelfCustodialTransaction(createPayment({ method: 1 }));

    expect(result.paymentType).toBe(PaymentType.Spark);
  });

  it('maps Token details as conversion with USD currency', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 2,
        details: { tag: 'Token', inner: { metadata: { ticker: 'USDB' } } },
      }),
    );

    expect(result.paymentType).toBe(PaymentType.Conversion);
    expect(result.amount.currency).toBe(WalletCurrency.Usd);
  });

  it('uses absolute value for amounts', () => {
    const result = mapSelfCustodialTransaction(createPayment({ amount: BigInt(-1000) }));

    expect(result.amount.amount).toBe(1000);
  });

  it('handles string amounts', () => {
    const result = mapSelfCustodialTransaction(createPayment({ amount: '750' }));

    expect(result.amount.amount).toBe(750);
  });

  it('always sets sourceAccountType to self-custodial', () => {
    const result = mapSelfCustodialTransaction(createPayment());

    expect(result.sourceAccountType).toBe(AccountType.SelfCustodial);
  });

  it('prefers the LNURL comment over the invoice description for the memo', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        details: {
          tag: 'Lightning',
          inner: {
            description: 'Payment to esaudeveloper',
            lnurlPayInfo: { comment: 'Dinner with Andrej' },
          },
        },
      }),
    );

    expect(result.memo).toBe('Dinner with Andrej');
  });

  it("shows the payer's comment on a payment received to a Lightning address", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        paymentType: 1,
        details: {
          tag: 'Lightning',
          inner: {
            description: undefined,
            lnurlReceiveMetadata: { senderComment: 'Dinner with Andrej' },
          },
        },
      }),
    );

    expect(result.memo).toBe('Dinner with Andrej');
  });

  it('falls back to the invoice description when there is no LNURL comment', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        details: {
          tag: 'Lightning',
          inner: {
            description: 'Payment to esaudeveloper',
            lnurlPayInfo: { comment: undefined },
          },
        },
      }),
    );

    expect(result.memo).toBe('Payment to esaudeveloper');
  });

  it('scales token payment fees from base units to USD cents and tags them as USD', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 2,
        fees: BigInt(1_500_000),
        details: {
          tag: 'Token',
          inner: { metadata: { ticker: 'USDB', decimals: 6, identifier: 'test' } },
        },
      }),
    );

    expect(result.fee?.currency).toBe(WalletCurrency.Usd);
    expect(result.fee?.amount).toBe(150);
  });

  it('keeps BTC payment fees in sats and tags them as BTC', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 0,
        fees: BigInt(42),
        details: { tag: 'Lightning', inner: {} },
      }),
    );

    expect(result.fee?.currency).toBe(WalletCurrency.Btc);
    expect(result.fee?.amount).toBe(42);
  });
});

describe('mapSelfCustodialTransactions', () => {
  it('maps array of payments', () => {
    const payments = [createPayment(), createPayment({ id: 'pay-2' })];
    const result = mapSelfCustodialTransactions(payments);

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('pay-1');
    expect(result[1].id).toBe('pay-2');
  });

  it('returns empty array for empty input', () => {
    const result = mapSelfCustodialTransactions([]);

    expect(result).toHaveLength(0);
  });
});

describe('mapCurrency', () => {
  it('maps Token payment details to USD', () => {
    expect(mapCurrency({ tag: 'Token', inner: {} } as never)).toBe(WalletCurrency.Usd);
  });

  it('maps Lightning payment details to BTC', () => {
    expect(mapCurrency({ tag: 'Lightning', inner: {} } as never)).toBe(WalletCurrency.Btc);
  });

  it('defaults to BTC when details are undefined', () => {
    expect(mapCurrency(undefined)).toBe(WalletCurrency.Btc);
  });
});

describe('mapper exhaustiveness', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('logs and falls back to Lightning when SDK returns PaymentMethod.Unknown', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 5, // PaymentMethod.Unknown
        details: { tag: 'Spark', inner: {} },
      }),
    );

    expect(result.paymentType).toBe(PaymentType.Lightning);
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('mapPaymentMethod'),
      }),
    );
  });

  it('maps PaymentMethod.Token (without Token details) to Conversion', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 2, // PaymentMethod.Token
        details: { tag: 'Spark', inner: {} },
      }),
    );

    expect(result.paymentType).toBe(PaymentType.Conversion);
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it('logs and falls back to Receive when SDK returns an unhandled paymentType', () => {
    const result = mapSelfCustodialTransaction(createPayment({ paymentType: 99 } as never));

    expect(result.direction).toBe(TransactionDirection.Receive);
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('mapDirection'),
      }),
    );
  });

  it('maps every known PaymentDetails tag to the right currency without logging', () => {
    expect(mapCurrency({ tag: 'Spark', inner: {} } as never)).toBe(WalletCurrency.Btc);
    expect(mapCurrency({ tag: 'Lightning', inner: {} } as never)).toBe(WalletCurrency.Btc);
    expect(mapCurrency({ tag: 'Withdraw', inner: {} } as never)).toBe(WalletCurrency.Btc);
    expect(mapCurrency({ tag: 'Deposit', inner: {} } as never)).toBe(WalletCurrency.Btc);
    expect(mapCurrency({ tag: 'Token', inner: {} } as never)).toBe(WalletCurrency.Usd);
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it('logs and falls back to BTC for an unknown PaymentDetails tag', () => {
    const result = mapCurrency({ tag: 'FutureTag', inner: {} } as never);

    expect(result).toBe(WalletCurrency.Btc);
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('mapCurrency'),
      }),
    );
  });
});

describe('edge cases', () => {
  it('handles zero-amount payment', () => {
    const payment = createPayment({ amount: BigInt(0) });
    const result = mapSelfCustodialTransaction(payment);

    expect(result.amount.amount).toBe(0);
  });

  it('handles zero-fee payment', () => {
    const payment = createPayment({ fees: BigInt(0) });
    const result = mapSelfCustodialTransaction(payment);

    expect(result.fee?.amount).toBe(0);
  });

  it('handles Deposit method as Onchain', () => {
    const payment = createPayment({
      method: 3,
      details: { tag: 'Deposit', inner: {} },
    });
    const result = mapSelfCustodialTransaction(payment);

    expect(result.paymentType).toBe(PaymentType.Onchain);
  });

  it('handles Withdraw method as Onchain', () => {
    const payment = createPayment({
      method: 4,
      details: { tag: 'Withdraw', inner: {} },
    });
    const result = mapSelfCustodialTransaction(payment);

    expect(result.paymentType).toBe(PaymentType.Onchain);
  });
});

describe('payments without details', () => {
  it('maps a details-less payment as BTC with no memo, address, ticker or conversion', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({ method: 1, details: undefined, amount: BigInt(321) }),
    );

    expect(result.amount).toEqual(
      expect.objectContaining({ amount: 321, currency: WalletCurrency.Btc }),
    );
    expect(result.memo).toBeUndefined();
    expect(result.lnAddress).toBeUndefined();
    expect(result.tokenTicker).toBeUndefined();
    expect(result.isConversion).toBe(false);
    expect(result.paymentType).toBe(PaymentType.Spark);
  });
});

describe('unhandled payment method', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('logs the raw value and falls back to Lightning for a method outside the enum', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({ method: 42, details: { tag: 'Spark', inner: {} } }),
    );

    expect(result.paymentType).toBe(PaymentType.Lightning);
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'transaction-mapper.mapPaymentMethod: unhandled SDK value 42',
      }),
    );
  });
});

describe('extractMemo', () => {
  it('reads the Spark invoice description', () => {
    expect(
      extractMemo(
        createPayment({
          details: {
            tag: 'Spark',
            inner: { invoiceDetails: { description: 'spark note' } },
          },
        }),
      ),
    ).toBe('spark note');
  });

  it('returns undefined for a Spark payment without invoice details', () => {
    expect(extractMemo(createPayment({ details: { tag: 'Spark', inner: {} } }))).toBeUndefined();
  });

  it('reads the Token invoice description', () => {
    expect(
      extractMemo(
        createPayment({
          details: {
            tag: 'Token',
            inner: { metadata: {}, invoiceDetails: { description: 'token note' } },
          },
        }),
      ),
    ).toBe('token note');
  });

  it('returns undefined for a Token payment without invoice details', () => {
    expect(
      extractMemo(createPayment({ details: { tag: 'Token', inner: { metadata: {} } } })),
    ).toBeUndefined();
  });

  it('returns undefined for a Lightning payment with neither comment nor description', () => {
    expect(
      extractMemo(createPayment({ details: { tag: 'Lightning', inner: {} } })),
    ).toBeUndefined();
  });

  it('returns undefined for onchain details, which carry no memo', () => {
    expect(extractMemo(createPayment({ details: { tag: 'Deposit', inner: {} } }))).toBeUndefined();
  });
});

describe('lightning address and token ticker', () => {
  it('surfaces the LNURL lightning address', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        details: {
          tag: 'Lightning',
          inner: { lnurlPayInfo: { lnAddress: 'bob@blink.sv' } },
        },
      }),
    );

    expect(result.lnAddress).toBe('bob@blink.sv');
    expect(result.tokenTicker).toBeUndefined();
  });

  it('leaves the lightning address undefined without LNURL info', () => {
    const result = mapSelfCustodialTransaction(createPayment());

    expect(result.lnAddress).toBeUndefined();
  });

  it('leaves the lightning address undefined for non-Lightning details', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({ method: 1, details: { tag: 'Spark', inner: {} } }),
    );

    expect(result.lnAddress).toBeUndefined();
  });

  it('surfaces the token ticker for token payments', () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 2,
        details: { tag: 'Token', inner: { metadata: { ticker: 'USDB', decimals: 6 } } },
      }),
    );

    expect(result.tokenTicker).toBe('USDB');
    expect(result.lnAddress).toBeUndefined();
  });
});

describe('hasConversion', () => {
  it('is true when the payment carries conversionDetails', () => {
    expect(hasConversion(createPayment({ conversionDetails: { from: 'x' } }))).toBe(true);
  });

  it('is true for Spark details with conversionInfo', () => {
    expect(
      hasConversion(
        createPayment({
          details: { tag: 'Spark', inner: { conversionInfo: { id: 'c' } } },
        }),
      ),
    ).toBe(true);
  });

  it('is true for Token details with conversionInfo', () => {
    expect(
      hasConversion(
        createPayment({
          details: { tag: 'Token', inner: { metadata: {}, conversionInfo: { id: 'c' } } },
        }),
      ),
    ).toBe(true);
  });

  it('is false for Spark or Token details without conversionInfo', () => {
    expect(hasConversion(createPayment({ details: { tag: 'Spark', inner: {} } }))).toBe(false);
    expect(
      hasConversion(createPayment({ details: { tag: 'Token', inner: { metadata: {} } } })),
    ).toBe(false);
  });

  it('is false for Lightning details, which carry no conversionInfo', () => {
    expect(hasConversion(createPayment())).toBe(false);
  });

  it('is false without details', () => {
    expect(hasConversion(createPayment({ details: undefined }))).toBe(false);
  });
});

describe('isKnownPayment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('accepts every non-token payment without consulting the token identifier', () => {
    expect(isKnownPayment(createPayment({ method: 0 }))).toBe(true);
    expect(isKnownPayment(createPayment({ method: 3, details: undefined }))).toBe(true);
    expect(mockRecordErrorOnce).not.toHaveBeenCalled();
  });

  it('rejects a token-method payment without details', () => {
    expect(isKnownPayment(createPayment({ method: 2, details: undefined }))).toBe(false);
    expect(mockRecordErrorOnce).not.toHaveBeenCalled();
  });

  it('rejects a token-method payment whose details are not Token details', () => {
    expect(isKnownPayment(createPayment({ method: 2, details: { tag: 'Spark', inner: {} } }))).toBe(
      false,
    );
    expect(mockRecordErrorOnce).not.toHaveBeenCalled();
  });

  it('accepts a token payment for the configured token identifier', () => {
    expect(
      isKnownPayment(
        createPayment({
          method: 2,
          details: { tag: 'Token', inner: { metadata: { identifier: 'test-token-id' } } },
        }),
      ),
    ).toBe(true);
    expect(mockRecordErrorOnce).not.toHaveBeenCalled();
  });

  it('drops a token payment for another token and records a deduped error', () => {
    expect(
      isKnownPayment(
        createPayment({
          method: 2,
          details: { tag: 'Token', inner: { metadata: { identifier: 'other-token' } } },
        }),
      ),
    ).toBe(false);
    expect(mockRecordErrorOnce).toHaveBeenCalledWith(
      'spark-unknown-token-payment:other-token',
      expect.objectContaining({
        message: 'Unknown token payment dropped: id=other-token expected=test-token-id',
      }),
    );
  });
});

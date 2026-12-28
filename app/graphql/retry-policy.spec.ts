import { ApolloLink, type ErrorLike, execute, gql, type Operation } from '@apollo/client';
import {
  createUnauthorizedRetryLink,
  hasIdempotencyKey,
  shouldRetryOperation,
  shouldRetryUnauthorized,
} from '@app/graphql/retry-policy';
import { Observable } from 'rxjs';
import { serverError } from '../../__tests__/helpers/apollo-errors';
import { linkContext } from '../../__tests__/helpers/apollo-link';

/** A settled network failure with no HTTP status, as a lost response surfaces. */
const networkError = new Error('Network request failed') as ErrorLike;
/** An expired-token failure the dedicated 401 retry link owns instead. */
const unauthorizedError = { statusCode: 401 } as unknown as ErrorLike;

const RETRYABLE_OPERATION = 'someRetryableQuery';
const NON_IDEMPOTENT_PAYMENT = 'lnInvoicePaymentSend';

/**
 * The custodial-to-self-custodial migration mutations. Each commits state the backend
 * refuses to re-run, so a resend after a lost response must be suppressed.
 */
const MIGRATION_OPERATIONS = ['migrationStart', 'migrationCommit', 'migrationLnAddressTransfer'];

/** Deleting the account cannot be undone, and the resend cannot authenticate itself either:
 *  it spent the only token that could. An authenticator's code check spends its
 *  registration: a resend after a lost answer is refused though the first turned it on.
 *  Removing the authenticator spends one of the hour's code checks on every try, as do
 *  the login method additions it guards. A card limit removal that landed leaves nothing
 *  for a resend to remove, and a card application that landed refuses a second one. A card
 *  order that landed is refused as in progress, then a resend orders a second card, and a
 *  card can hold only one open replacement request. A card close follows a zero balance
 *  read, which a resend would act on after it went stale. */
const IRREVERSIBLE_OPERATIONS = [
  ...MIGRATION_OPERATIONS,
  'accountDelete',
  'userTotpRegistrationValidate',
  'userTotpDelete',
  'userEmailRegistrationInitiate',
  'userPhoneRegistrationValidate',
  'cardSpendingLimitRemove',
  'cardConsumerApplicationCreate',
  'cardCreate',
  'cardReplace',
  'cardClose',
];

/**
 * The on-chain fee quotes, single-speed and by-speed alike. A silent resend with backoff
 * only holds the send screen on a spinner, since the caller surfaces the failure and lets
 * the sender ask again.
 */
const ONCHAIN_FEE_QUOTES = [
  'onChainTxFee',
  'onChainUsdTxFee',
  'onChainUsdTxFeeAsBtcDenominated',
  'onChainTxFeeBySpeed',
  'onChainUsdTxFeeBySpeed',
  'onChainUsdTxFeeAsBtcDenominatedBySpeed',
];

/** The custodial Lightning send-all: the quote is shown for the sender to ask again, and
 *  the send carries an idempotency key a blind resend would only meet as a 409. */
const LN_SEND_ALL_OPERATIONS = ['lnInvoiceSendAllFeeProbe', 'lnInvoicePaymentSendAll'];

describe('shouldRetryOperation', () => {
  it('does not retry when there is no error', () => {
    expect(shouldRetryOperation(null, RETRYABLE_OPERATION)).toBe(false);
  });

  it('retries a retryable operation that failed with a network error', () => {
    expect(shouldRetryOperation(networkError, RETRYABLE_OPERATION)).toBe(true);
  });

  it('does not retry a 401, whatever the operation', () => {
    expect(shouldRetryOperation(unauthorizedError, RETRYABLE_OPERATION)).toBe(false);
  });

  /** The server refused the query itself, before running any of it: the same request can
   *  only be refused again. */
  it('does not resend a request the server refused as invalid', () => {
    const refused = serverError(400, {
      errors: [{ message: "cannot query field 'nope'", extensions: { code: 'INVALID_FIELD' } }],
    });
    expect(shouldRetryOperation(refused, RETRYABLE_OPERATION)).toBe(false);
  });

  it('still retries a 400 that is not a GraphQL answer', () => {
    expect(shouldRetryOperation(serverError(400), RETRYABLE_OPERATION)).toBe(true);
  });

  it('still retries a 500 that carries GraphQL errors', () => {
    const failed = serverError(500, { errors: [{ message: 'Internal' }] });
    expect(shouldRetryOperation(failed, RETRYABLE_OPERATION)).toBe(true);
  });

  it('does not retry a non-idempotent payment send', () => {
    expect(shouldRetryOperation(networkError, NON_IDEMPOTENT_PAYMENT)).toBe(false);
  });

  it('retries a BTC Map place submission, which its submissionId makes idempotent', () => {
    // btcMapPlaceSubmit stays off the no-retry list on purpose: every retry of
    // an attempt carries the attempt's client-minted submissionId, so a resent
    // request updates the original submission instead of duplicating the place.
    // If that keying ever goes away, this operation belongs on the no-retry list.
    expect(shouldRetryOperation(networkError, 'btcMapPlaceSubmit')).toBe(true);
  });

  it('does not resend a new on-chain address request, which mints one per landing', () => {
    expect(shouldRetryOperation(networkError, 'onChainAddressCreate')).toBe(false);
  });

  it('retries freezing or locking a card, which sets the same status again harmlessly', () => {
    expect(shouldRetryOperation(networkError, 'cardUpdate')).toBe(true);
  });

  it('does not retry an on-chain send-all', () => {
    expect(shouldRetryOperation(networkError, 'onChainPaymentSendAll')).toBe(false);
  });

  LN_SEND_ALL_OPERATIONS.forEach((operationName) => {
    it(`does not resend a Lightning send-all ${operationName} after a lost response`, () => {
      expect(shouldRetryOperation(networkError, operationName)).toBe(false);
    });
  });

  describe('on-chain fee quotes', () => {
    ONCHAIN_FEE_QUOTES.forEach((operationName) => {
      it(`does not resend ${operationName} behind the sender's back`, () => {
        expect(shouldRetryOperation(networkError, operationName)).toBe(false);
      });
    });
  });

  describe('irreversible custodial-to-self-custodial migration mutations', () => {
    IRREVERSIBLE_OPERATIONS.forEach((operationName) => {
      it(`does not resend ${operationName} after a lost response`, () => {
        expect(shouldRetryOperation(networkError, operationName)).toBe(false);
      });
    });
  });
});

describe('shouldRetryUnauthorized', () => {
  it('does not retry when there is no error', () => {
    expect(shouldRetryUnauthorized(null, RETRYABLE_OPERATION)).toBe(false);
  });

  it('does not retry a failure that is not a 401', () => {
    expect(shouldRetryUnauthorized(networkError, RETRYABLE_OPERATION)).toBe(false);
  });

  it('retries a 401 on an ordinary operation', () => {
    expect(shouldRetryUnauthorized(unauthorizedError, RETRYABLE_OPERATION)).toBe(true);
  });

  /** The resend carries the same token, so it can only 401 again; for these it also risks a
   *  second, irreversible landing. */
  it('does not retry a 401 on a non-idempotent payment send', () => {
    expect(shouldRetryUnauthorized(unauthorizedError, NON_IDEMPOTENT_PAYMENT)).toBe(false);
  });

  it('retries a 401 on a BTC Map place submission, idempotent by submissionId', () => {
    // Same reasoning as the transport retry: the resent request carries the
    // attempt's submissionId, so the backend deduplicates it.
    expect(shouldRetryUnauthorized(unauthorizedError, 'btcMapPlaceSubmit')).toBe(true);
  });

  it('does not retry a 401 on a new on-chain address request', () => {
    expect(shouldRetryUnauthorized(unauthorizedError, 'onChainAddressCreate')).toBe(false);
  });

  LN_SEND_ALL_OPERATIONS.forEach((operationName) => {
    it(`does not retry a 401 on a Lightning send-all ${operationName}`, () => {
      expect(shouldRetryUnauthorized(unauthorizedError, operationName)).toBe(false);
    });
  });

  IRREVERSIBLE_OPERATIONS.forEach((operationName) => {
    it(`does not retry a 401 on ${operationName}`, () => {
      expect(shouldRetryUnauthorized(unauthorizedError, operationName)).toBe(false);
    });
  });
});

/** A minimal Operation whose context carries the given headers. */
const operationWithHeaders = (headers?: Record<string, unknown>): Operation =>
  ({ getContext: () => (headers ? { headers } : {}) }) as unknown as Operation;

describe('hasIdempotencyKey', () => {
  it('detects the key as sent by the payment hooks', () => {
    expect(hasIdempotencyKey(operationWithHeaders({ 'X-Idempotency-Key': 'some-uuid' }))).toBe(
      true,
    );
  });

  it('detects the key regardless of header casing', () => {
    expect(hasIdempotencyKey(operationWithHeaders({ 'x-idempotency-key': 'some-uuid' }))).toBe(
      true,
    );
  });

  it('ignores an empty key value', () => {
    expect(hasIdempotencyKey(operationWithHeaders({ 'X-Idempotency-Key': '' }))).toBe(false);
  });

  it('is false for other headers', () => {
    expect(hasIdempotencyKey(operationWithHeaders({ authorization: 'Bearer t' }))).toBe(false);
  });

  it('is false when the context has no headers', () => {
    expect(hasIdempotencyKey(operationWithHeaders(undefined))).toBe(false);
  });
});

describe('createUnauthorizedRetryLink', () => {
  const UNAUTHORIZED_RETRY_DELAY_MS = 5000;

  /** The link resolves its retry through promises, so the clock alone does not settle it. */
  const flush = () =>
    new Promise<void>((resolve) => {
      setImmediate(resolve);
    });

  const runAgainstFailingServer = (
    request: Parameters<typeof execute>[1],
    error: ErrorLike = serverError(401),
  ) => {
    const attempts = { count: 0 };
    const failingServer = new ApolloLink(
      () =>
        new Observable((observer) => {
          attempts.count += 1;
          observer.error(error);
        }),
    );
    const errors: unknown[] = [];
    execute(
      ApolloLink.from([createUnauthorizedRetryLink(), failingServer]),
      request,
      linkContext,
    ).subscribe({ error: (received) => errors.push(received) });
    return { attempts, errors };
  };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("retries an anonymous operation's 401 once after 5 seconds, then surfaces the error", async () => {
    const { attempts, errors } = runAgainstFailingServer({
      query: gql`
        query {
          me {
            id
          }
        }
      `,
    });
    await flush();
    expect(attempts.count).toBe(1);

    jest.advanceTimersByTime(UNAUTHORIZED_RETRY_DELAY_MS - 1);
    await flush();
    expect(attempts.count).toBe(1);

    jest.advanceTimersByTime(1);
    await flush();
    expect(attempts.count).toBe(2);

    jest.advanceTimersByTime(UNAUTHORIZED_RETRY_DELAY_MS * 10);
    await flush();
    expect(attempts.count).toBe(2);
    expect(errors).toHaveLength(1);
  });

  it('never retries an operation that carries an idempotency key', async () => {
    const { attempts, errors } = runAgainstFailingServer({
      query: gql`
        query someRetryableQuery {
          me {
            id
          }
        }
      `,
      context: { headers: { 'X-Idempotency-Key': 'some-uuid' } },
    });
    await flush();

    jest.advanceTimersByTime(UNAUTHORIZED_RETRY_DELAY_MS * 4);
    await flush();

    expect(attempts.count).toBe(1);
    expect(errors).toHaveLength(1);
  });

  it('does not retry a failure that is not a 401', async () => {
    const { attempts } = runAgainstFailingServer(
      {
        query: gql`
          query someRetryableQuery {
            me {
              id
            }
          }
        `,
      },
      serverError(500),
    );
    await flush();

    jest.advanceTimersByTime(UNAUTHORIZED_RETRY_DELAY_MS * 4);
    await flush();

    expect(attempts.count).toBe(1);
  });
});

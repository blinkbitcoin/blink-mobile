import { ApolloLink } from '@apollo/client';
import { getSendFaultMode, SendFaultMode } from '@app/config/send-fault-injection';
import { map, Observable } from 'rxjs';

/** The custodial payment mutations, by operation name. */
const PAYMENT_MUTATIONS: ReadonlySet<string> = new Set([
  'intraLedgerPaymentSend',
  'intraLedgerUsdPaymentSend',
  'lnInvoicePaymentSend',
  'lnInvoicePaymentSendAll',
  'lnNoAmountInvoicePaymentSend',
  'lnNoAmountUsdInvoicePaymentSend',
  'onChainPaymentSend',
  'onChainPaymentSendAll',
  'onChainUsdPaymentSend',
  'onChainUsdPaymentSendAsBtcDenominated',
]);

/** The looks a send makes for an earlier one, by operation name. */
const SEND_LOOKUPS: ReadonlySet<string> = new Set([
  'sendAttemptByPaymentHash',
  'sendAttemptsToAddress',
  'sendAttemptsFromWallet',
]);

/** How long a slow send's answer is held before it is dropped: long enough to close the
 *  app, or leave review and send again, while the send is still in flight. */
export const SLOW_DROP_DELAY_MS = 90_000;

/** What a phone that lost its connection sees: fetch's own failure. */
const networkFailure = () => new TypeError('Network request failed');

const failed = (): Observable<ApolloLink.Result> =>
  new Observable((observer) => {
    observer.error(networkFailure());
  });

/** Emulates staging's edge-proxy 409 Conflict when the same X-Idempotency-Key is replayed
 *  against the local backend (which runs without the edge proxy). */
const droppedIdempotencyKeys = new Set<string>();

const idempotencyConflictError = () =>
  Object.assign(new Error('Response not successful: Received status code 409'), {
    statusCode: 409,
    result: { error: 'the idempotency key already exist' },
  });

/** Lets the operation reach the backend, drops its answer, and fails `delayMs` later. */
const answerDropped = (
  operation: ApolloLink.Operation,
  forward: ApolloLink.ForwardFunction,
  delayMs: number,
): Observable<ApolloLink.Result> =>
  new Observable((observer) => {
    const headers = operation.getContext().headers as Record<string, string> | undefined;
    const key = headers?.['X-Idempotency-Key'] ?? headers?.['x-idempotency-key'];
    if (key && droppedIdempotencyKeys.has(key)) {
      observer.error(idempotencyConflictError());
      return undefined;
    }
    if (key) droppedIdempotencyKeys.add(key);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const subscription = forward(operation).subscribe({
      error: (err: unknown) => observer.error(err),
      complete: () => {
        timer = setTimeout(() => observer.error(networkFailure()), delayMs);
      },
    });
    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  });

/** A look's answer with no transaction in it: an empty list, or a connection's last page
 *  with no edges, as before the send shows in the history. */
const withoutTransactions = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutTransactions);
  if (!value || typeof value !== 'object') return value;
  const entries = Object.entries(value).map(([key, inner]) => {
    if (key === 'transactionsByPaymentHash' || key === 'edges') return [key, []];
    if (key === 'pageInfo') return [key, { ...inner, hasNextPage: false, endCursor: null }];
    return [key, withoutTransactions(inner)];
  });
  return Object.fromEntries(entries);
};

const historyUnseen = (
  operation: ApolloLink.Operation,
  forward: ApolloLink.ForwardFunction,
): Observable<ApolloLink.Result> =>
  forward(operation).pipe(
    map((result) => ({
      ...result,
      data: withoutTransactions(result.data) as ApolloLink.Result['data'],
    })),
  );

/** Whether the client may carry the link: a dev build talking to staging or local, only. */
export const isSendFaultInjectionAvailable = (instanceId: string): boolean =>
  __DEV__ && (instanceId === 'Staging' || instanceId === 'Local');

/**
 * Breaks custodial sends as the developer screen's switch says (send-fault-injection),
 * passing every other operation through as it is.
 */
const createSendFaultInjectionLink = (): ApolloLink =>
  new ApolloLink((operation, forward) => {
    const mode = getSendFaultMode();
    const name = operation.operationName ?? '';
    const isLookup = SEND_LOOKUPS.has(name);
    const isLookupFailing = isLookup && mode === SendFaultMode.HistoryDown;
    if (isLookupFailing) return failed();
    const isLookupUnseen = isLookup && mode === SendFaultMode.DropAnswerUnseen;
    if (isLookupUnseen) return historyUnseen(operation, forward);
    if (!PAYMENT_MUTATIONS.has(name)) return forward(operation);

    switch (mode) {
      case SendFaultMode.FailBeforeSend:
        return failed();
      case SendFaultMode.DropAnswer:
      case SendFaultMode.DropAnswerUnseen:
        return answerDropped(operation, forward, 0);
      case SendFaultMode.SlowThenDrop:
        return answerDropped(operation, forward, SLOW_DROP_DELAY_MS);
      default:
        return forward(operation);
    }
  });

/** The links a client for the instance carries to break sends: the fault link for a dev
 *  build talking to staging, and none for any other. */
export const sendFaultInjectionLinksFor = (instanceId: string): ApolloLink[] =>
  isSendFaultInjectionAvailable(instanceId) ? [createSendFaultInjectionLink()] : [];

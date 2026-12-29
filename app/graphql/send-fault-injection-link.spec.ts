import { ApolloLink, execute, gql } from '@apollo/client';
import {
  resetSendFaultModeForTests,
  SendFaultMode,
  setSendFaultMode,
} from '@app/config/send-fault-injection';
import {
  isSendFaultInjectionAvailable,
  SLOW_DROP_DELAY_MS,
  sendFaultInjectionLinksFor,
} from '@app/graphql/send-fault-injection-link';
import { it } from '@jest/globals';
import { Observable } from 'rxjs';

import { linkContext } from '../../__tests__/helpers/apollo-link';

const globals = global as unknown as { __DEV__: boolean };

/** The link a dev build's client for staging carries. */
const faultLink = (): ApolloLink => {
  const [link] = sendFaultInjectionLinksFor('Staging');
  return link;
};

const ANSWER: ApolloLink.Result = { data: { intraLedgerPaymentSend: { status: 'SUCCESS' } } };

const operation = (name: string, kind: 'mutation' | 'query') => ({
  query: gql(`${kind} ${name} { __typename }`),
});

/** Runs an operation through the link to a backend that answers it, and reports what
 *  the app sees and whether the backend was reached. */
const run = (name: string, kind: 'mutation' | 'query' = 'mutation') => {
  const reached = jest.fn();
  const backend = new ApolloLink(
    () =>
      new Observable<ApolloLink.Result>((observer) => {
        reached();
        observer.next(ANSWER);
        observer.complete();
      }),
  );
  const seen = new Promise<{ result?: ApolloLink.Result; error?: unknown }>((resolve) => {
    execute(ApolloLink.from([faultLink(), backend]), operation(name, kind), linkContext).subscribe({
      next: (result) => resolve({ result }),
      error: (error) => resolve({ error }),
    });
  });
  return { seen, reached };
};

describe('the send fault link', () => {
  beforeEach(() => {
    resetSendFaultModeForTests();
    globals.__DEV__ = true;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('passes a send through as it is while off', async () => {
    const { seen, reached } = run('intraLedgerPaymentSend');

    expect(await seen).toEqual({ result: ANSWER });
    expect(reached).toHaveBeenCalled();
  });

  it("drops a send's answer once the backend has it, failing as a lost connection", async () => {
    setSendFaultMode(SendFaultMode.DropAnswer);

    const { seen, reached } = run('onChainPaymentSend');
    const { error } = await seen;

    expect(reached).toHaveBeenCalled();
    expect(error).toEqual(new TypeError('Network request failed'));
  });

  it('fails a send before it leaves the phone', async () => {
    setSendFaultMode(SendFaultMode.FailBeforeSend);

    const { seen, reached } = run('lnInvoicePaymentSend');

    expect((await seen).error).toEqual(new TypeError('Network request failed'));
    expect(reached).not.toHaveBeenCalled();
  });

  it("holds a send's answer, then drops it", async () => {
    jest.useFakeTimers();
    setSendFaultMode(SendFaultMode.SlowThenDrop);
    const settled = jest.fn();

    const { seen, reached } = run('lnInvoicePaymentSendAll');
    seen.then(settled);
    await jest.advanceTimersByTimeAsync(SLOW_DROP_DELAY_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);

    expect((await seen).error).toEqual(new TypeError('Network request failed'));
    expect(reached).toHaveBeenCalled();
  });

  it("passes the backend's own failure through", async () => {
    setSendFaultMode(SendFaultMode.DropAnswer);
    const backend = new ApolloLink(
      () =>
        new Observable<ApolloLink.Result>((observer) => {
          observer.error(new Error('backend down'));
        }),
    );

    const error = await new Promise((resolve) => {
      execute(
        ApolloLink.from([faultLink(), backend]),
        operation('intraLedgerPaymentSend', 'mutation'),
        linkContext,
      ).subscribe({ error: resolve });
    });

    expect(error).toEqual(new Error('backend down'));
  });

  it('lets a send go when only the history is down', async () => {
    setSendFaultMode(SendFaultMode.HistoryDown);

    expect(await run('intraLedgerPaymentSend').seen).toEqual({ result: ANSWER });
  });

  it.each(['sendAttemptByPaymentHash', 'sendAttemptsToAddress', 'sendAttemptsFromWallet'])(
    'fails the look %s while the history is down',
    async (name) => {
      setSendFaultMode(SendFaultMode.HistoryDown);

      const { seen, reached } = run(name, 'query');

      expect((await seen).error).toEqual(new TypeError('Network request failed'));
      expect(reached).not.toHaveBeenCalled();
    },
  );

  it("drops a send's answer while the history does not show it yet", async () => {
    setSendFaultMode(SendFaultMode.DropAnswerUnseen);

    const { seen, reached } = run('intraLedgerPaymentSend');

    expect((await seen).error).toEqual(new TypeError('Network request failed'));
    expect(reached).toHaveBeenCalled();
  });

  it('answers the looks for a send with no transactions while the history does not show it', async () => {
    setSendFaultMode(SendFaultMode.DropAnswerUnseen);
    const tx = { __typename: 'Transaction', id: 'tx-1' };
    const answer: ApolloLink.Result = {
      data: {
        me: {
          id: 'me',
          defaultAccount: {
            walletById: { id: 'w', transactionsByPaymentHash: [tx] },
            transactions: {
              pageInfo: { hasNextPage: true, endCursor: 'c1' },
              edges: [{ node: tx }],
            },
          },
        },
      },
    };
    const backend = new ApolloLink(
      () =>
        new Observable<ApolloLink.Result>((observer) => {
          observer.next(answer);
          observer.complete();
        }),
    );

    const result = await new Promise<ApolloLink.Result>((resolve) => {
      execute(
        ApolloLink.from([faultLink(), backend]),
        operation('sendAttemptsFromWallet', 'query'),
        linkContext,
      ).subscribe({ next: resolve });
    });

    expect(result.data).toEqual({
      me: {
        id: 'me',
        defaultAccount: {
          walletById: { id: 'w', transactionsByPaymentHash: [] },
          transactions: { pageInfo: { hasNextPage: false, endCursor: null }, edges: [] },
        },
      },
    });
  });

  it('leaves every other operation alone, whatever the switch says', async () => {
    setSendFaultMode(SendFaultMode.FailBeforeSend);

    expect(await run('homeAuthed', 'query').seen).toEqual({ result: ANSWER });
  });

  it('stops holding an answer once nobody waits for it', () => {
    jest.useFakeTimers();
    setSendFaultMode(SendFaultMode.SlowThenDrop);
    const backend = new ApolloLink(
      () =>
        new Observable<ApolloLink.Result>((observer) => {
          observer.next(ANSWER);
          observer.complete();
        }),
    );
    const error = jest.fn();

    const subscription = execute(
      ApolloLink.from([faultLink(), backend]),
      operation('intraLedgerPaymentSend', 'mutation'),
      linkContext,
    ).subscribe({ error });
    subscription.unsubscribe();
    jest.advanceTimersByTime(SLOW_DROP_DELAY_MS);

    expect(error).not.toHaveBeenCalled();
  });
});

describe('isSendFaultInjectionAvailable', () => {
  afterEach(() => {
    globals.__DEV__ = true;
  });

  it.each(['Staging', 'Local'])('is available to a dev build talking to %s', (instanceId) => {
    expect(isSendFaultInjectionAvailable(instanceId)).toBe(true);
  });

  it.each(['Main', 'Custom'])('is never available against %s', (instanceId) => {
    expect(isSendFaultInjectionAvailable(instanceId)).toBe(false);
  });

  it('is never available to a release build', () => {
    globals.__DEV__ = false;

    expect(isSendFaultInjectionAvailable('Staging')).toBe(false);
  });
});

describe('sendFaultInjectionLinksFor', () => {
  afterEach(() => {
    globals.__DEV__ = true;
  });

  it("gives a dev build's client for staging the fault link", () => {
    expect(sendFaultInjectionLinksFor('Staging')).toHaveLength(1);
  });

  it('gives any other client none', () => {
    expect(sendFaultInjectionLinksFor('Main')).toEqual([]);
    globals.__DEV__ = false;
    expect(sendFaultInjectionLinksFor('Staging')).toEqual([]);
  });
});

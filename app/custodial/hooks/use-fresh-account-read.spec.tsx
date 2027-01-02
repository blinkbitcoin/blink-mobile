import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { FreshAccountRead, useFreshAccountRead } from '@app/custodial/hooks/use-fresh-account-read';
import { SettingsScreenDocument, type SettingsScreenQuery } from '@app/graphql/generated';
import { act, renderHook } from '@testing-library/react-native';
import type React from 'react';
import { Observable } from 'rxjs';

const meWith = (sats: number): SettingsScreenQuery => ({
  __typename: 'Query',
  me: {
    __typename: 'User',
    id: 'user-1',
    username: 'user',
    language: 'en',
    totpEnabled: false,
    phone: null,
    email: null,
    defaultAccount: {
      __typename: 'ConsumerAccount',
      id: 'account-1',
      defaultWalletId: 'btc-wallet',
      wallets: [
        {
          __typename: 'BTCWallet',
          id: 'btc-wallet',
          balance: sats,
          walletCurrency: 'BTC',
        },
      ],
    },
  },
});

type Answer = { data?: SettingsScreenQuery; fails?: boolean; errors?: string[] };

/** A network the test answers by hand: each request waits for `answer`. */
const makeNetwork = async () => {
  const pending: ((answer: Answer) => void)[] = [];
  const link = new ApolloLink(
    () =>
      new Observable<ApolloLink.Result>((observer) => {
        pending.push(({ data, fails, errors }) => {
          if (fails) {
            observer.error(new Error('network down'));
            return;
          }
          const graphQLErrors = errors?.map((message) => ({ message }));
          observer.next({ data, errors: graphQLErrors } as ApolloLink.Result);
          observer.complete();
        });
      }),
  );
  const answer = async (reply: Answer) => {
    const next = pending.shift();
    await act(async () => {
      next?.(reply);
    });
  };
  return { link, answer, requests: () => pending.length };
};

const makeClient = (link: ApolloLink, cachedSats?: number) => {
  const cache = new InMemoryCache({
    possibleTypes: { Wallet: ['BTCWallet', 'UsdWallet'] },
  });
  if (cachedSats !== undefined) {
    cache.writeQuery({ query: SettingsScreenDocument, data: meWith(cachedSats) });
  }
  return new ApolloClient({ link, cache });
};

const cachedSats = (client: ApolloClient) =>
  client.readQuery<SettingsScreenQuery>({ query: SettingsScreenDocument })?.me?.defaultAccount
    .wallets[0]?.balance;

type Props = { client: ApolloClient; isEnabled: boolean };

/** The client the provider hands down; the wrapper gets no props of its own, so a test
 *  switches it here before re-rendering. */
let currentClient: ApolloClient;

const ClientWrapper: React.FC<React.PropsWithChildren> = ({ children }) => (
  <ApolloProvider client={currentClient}>{children}</ApolloProvider>
);

const renderRead = async ({ client, isEnabled }: Props) => {
  currentClient = client;
  const rendered = await renderHook(
    ({ enabled }: { enabled: boolean }) => useFreshAccountRead(enabled),
    { initialProps: { enabled: isEnabled }, wrapper: ClientWrapper },
  );
  const rerender = async (next: Props) => {
    currentClient = next.client;
    await rendered.rerender({ enabled: next.isEnabled });
  };
  return { result: rendered.result, rerender };
};

describe('useFreshAccountRead', () => {
  it('is idle while disabled, and reads nothing', async () => {
    const network = await makeNetwork();
    const client = makeClient(network.link, 6_000_000);

    const { result } = await renderRead({ client, isEnabled: false });
    await act(async () => {});

    expect(result.current).toBe(FreshAccountRead.Idle);
    expect(network.requests()).toBe(0);
  });

  /** The cache holds a balance the network no longer reports: the read stays out until
   *  the network itself answers, and its answer lands in the cache for every reader. */
  it('is pending while the network is out, then confirmed with the answer in the cache', async () => {
    const network = await makeNetwork();
    const client = makeClient(network.link, 6_000_000);
    const { result } = await renderRead({ client, isEnabled: true });
    await act(async () => {});
    expect(result.current).toBe(FreshAccountRead.Pending);

    await network.answer({ data: meWith(100_000) });

    expect(result.current).toBe(FreshAccountRead.Confirmed);
    expect(cachedSats(client)).toBe(100_000);
  });

  /** Another query writing the cache while the read is out says nothing about whether
   *  the network answered this one. */
  it('stays pending while other writes land in the cache', async () => {
    const network = await makeNetwork();
    const client = makeClient(network.link, 6_000_000);
    const { result } = await renderRead({ client, isEnabled: true });
    await act(async () => {});

    await act(async () => {
      client.cache.modify({ id: 'User:user-1', fields: { language: () => 'es' } });
    });

    expect(result.current).toBe(FreshAccountRead.Pending);
  });

  it('fails when the network does, and stays failed when the cache is written again', async () => {
    const network = await makeNetwork();
    const client = makeClient(network.link, 6_000_000);
    const { result } = await renderRead({ client, isEnabled: true });
    await act(async () => {});

    await network.answer({ fails: true });
    expect(result.current).toBe(FreshAccountRead.Failed);

    await act(async () => {
      client.cache.modify({ id: 'User:user-1', fields: { language: () => 'es' } });
    });

    expect(result.current).toBe(FreshAccountRead.Failed);
    expect(cachedSats(client)).toBe(6_000_000);
  });

  it('fails when the network answers with an error', async () => {
    const network = await makeNetwork();
    const client = makeClient(network.link, 6_000_000);
    const { result } = await renderRead({ client, isEnabled: true });
    await act(async () => {});

    await network.answer({ errors: ['Not authorized'] });

    expect(result.current).toBe(FreshAccountRead.Failed);
  });

  /** A fresh login is a new session, read anew; nothing of the last one carries over. */
  it('reads again, pending, when enabled again for a new session', async () => {
    const network = await makeNetwork();
    const client = makeClient(network.link, 6_000_000);
    const { result, rerender } = await renderRead({ client, isEnabled: true });
    await act(async () => {});
    await network.answer({ data: meWith(100_000) });
    expect(result.current).toBe(FreshAccountRead.Confirmed);

    await rerender({ client, isEnabled: false });
    await act(async () => {});
    expect(result.current).toBe(FreshAccountRead.Idle);
    await rerender({ client, isEnabled: true });

    expect(result.current).toBe(FreshAccountRead.Pending);
    await act(async () => {});
    expect(network.requests()).toBe(1);
  });

  /** Another account brings its own client: the last client's status says nothing about
   *  it, and an answer the last client gets late is not taken for this one. */
  it("starts over, pending, for a new client, and ignores the last client's late answer", async () => {
    const firstNetwork = await makeNetwork();
    const firstClient = makeClient(firstNetwork.link, 6_000_000);
    const secondNetwork = await makeNetwork();
    const secondClient = makeClient(secondNetwork.link, 6_000_000);
    const { result, rerender } = await renderRead({ client: firstClient, isEnabled: true });
    await act(async () => {});

    await rerender({ client: secondClient, isEnabled: true });
    await act(async () => {});
    expect(result.current).toBe(FreshAccountRead.Pending);

    await firstNetwork.answer({ data: meWith(100_000) });
    expect(result.current).toBe(FreshAccountRead.Pending);

    await secondNetwork.answer({ data: meWith(200_000) });
    expect(result.current).toBe(FreshAccountRead.Confirmed);
  });

  /** A status a client already confirmed must not leak onto the next client for the
   *  render before the read resets it: that render would decide from a read this
   *  client never made. */
  it('is pending on the very render that brings a new client, after the last one confirmed', async () => {
    const firstNetwork = await makeNetwork();
    const firstClient = makeClient(firstNetwork.link, 6_000_000);
    const secondNetwork = await makeNetwork();
    const secondClient = makeClient(secondNetwork.link, 6_000_000);
    /** Every status the hook rendered with the client it rendered under: a rerender
     *  flushes the effects before the test can look, so only this sees the first one. */
    const rendered: { client: ApolloClient; status: FreshAccountRead }[] = [];
    currentClient = firstClient;
    const { rerender } = await renderHook(
      () => {
        const status = useFreshAccountRead(true);
        rendered.push({ client: currentClient, status });
        return status;
      },
      { wrapper: ClientWrapper },
    );
    await act(async () => {});
    await firstNetwork.answer({ data: meWith(100_000) });
    expect(rendered.at(-1)?.status).toBe(FreshAccountRead.Confirmed);

    currentClient = secondClient;
    await rerender({});

    const underSecondClient = rendered.filter(({ client }) => client === secondClient);
    expect(underSecondClient.length).toBeGreaterThan(0);
    expect(underSecondClient.map(({ status }) => status)).not.toContain(FreshAccountRead.Confirmed);
  });

  describe('a network that never answers', () => {
    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    /** Nothing that waits on the read may wait for the whole session. */
    it('counts the read as failed after ten seconds, and keeps it failed when the answer lands late', async () => {
      const network = await makeNetwork();
      const client = makeClient(network.link, 6_000_000);
      const { result } = await renderRead({ client, isEnabled: true });
      await act(async () => {});

      await act(async () => {
        jest.advanceTimersByTime(9_999);
      });
      expect(result.current).toBe(FreshAccountRead.Pending);

      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(result.current).toBe(FreshAccountRead.Failed);

      await network.answer({ data: meWith(100_000) });
      expect(result.current).toBe(FreshAccountRead.Failed);
    });

    it('keeps a late failure failed', async () => {
      const network = await makeNetwork();
      const client = makeClient(network.link, 6_000_000);
      const { result } = await renderRead({ client, isEnabled: true });
      await act(async () => {});
      await act(async () => {
        jest.advanceTimersByTime(10_000);
      });

      await network.answer({ fails: true });

      expect(result.current).toBe(FreshAccountRead.Failed);
    });

    it('keeps an answer that lands in time, whatever the timer does after', async () => {
      const network = await makeNetwork();
      const client = makeClient(network.link, 6_000_000);
      const { result } = await renderRead({ client, isEnabled: true });
      await act(async () => {});

      await network.answer({ data: meWith(100_000) });
      await act(async () => {
        jest.advanceTimersByTime(10_000);
      });

      expect(result.current).toBe(FreshAccountRead.Confirmed);
    });
  });

  it('ignores an answer that lands after the read was disabled', async () => {
    const network = await makeNetwork();
    const client = makeClient(network.link, 6_000_000);
    const { result, rerender } = await renderRead({ client, isEnabled: true });
    await act(async () => {});

    await rerender({ client, isEnabled: false });
    await act(async () => {});
    await network.answer({ fails: true });

    expect(result.current).toBe(FreshAccountRead.Idle);
  });
});

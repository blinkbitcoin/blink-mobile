import { ApolloClient, ApolloLink, gql, InMemoryCache } from '@apollo/client';
import { ApolloProvider, useLazyQuery as useLazyQueryRejecting } from '@apollo/client/react';
import { useLazyQuery, useQuery } from '@app/graphql/apollo-react-hooks';
import { act, renderHook } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { Observable, of, throwError } from 'rxjs';

/**
 * The generated hooks' useLazyQuery keeps Apollo Client 3's promise, which the app's call
 * sites were written for: it resolves with the error rather than rejecting, and the
 * request survives an unmount.
 */

const QUERY = gql`
  query lazyProbe {
    globals {
      network
    }
  }
`;

const data = { globals: { __typename: 'Globals', network: 'mainnet' } };

const wrapperFor = (link: ApolloLink) => {
  // As client.tsx configures it.
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link,
    defaultOptions: { watchQuery: { notifyOnNetworkStatusChange: false } },
  });
  return Object.assign(
    ({ children }: PropsWithChildren) => (
      <ApolloProvider client={client}>{children}</ApolloProvider>
    ),
    { displayName: 'ApolloWrapper' },
  );
};

const failing = (error: unknown) => new ApolloLink(() => throwError(() => error));

describe('useLazyQuery from apollo-react-hooks', () => {
  it('resolves with the data on success', async () => {
    const { result } = await renderHook(() => useLazyQuery(QUERY), {
      wrapper: wrapperFor(new ApolloLink(() => of({ data }))),
    });

    let settled: unknown;
    await act(async () => {
      settled = await result.current[0]();
    });

    expect(settled).toEqual(expect.objectContaining({ data }));
  });

  it('resolves with the error instead of rejecting', async () => {
    const failure = new TypeError('Network request failed');
    const { result } = await renderHook(() => useLazyQuery(QUERY), {
      wrapper: wrapperFor(failing(failure)),
    });

    let settled: { data?: unknown; error?: unknown } | undefined;
    await act(async () => {
      settled = await result.current[0]();
    });

    expect(settled?.error).toBe(failure);
    expect(settled?.data).toBeUndefined();
    expect(result.current[1].error).toBe(failure);
  });

  it('resolves with the error when the server answers with GraphQL errors', async () => {
    const { result } = await renderHook(() => useLazyQuery(QUERY), {
      wrapper: wrapperFor(new ApolloLink(() => of({ errors: [{ message: 'Not Authorized' }] }))),
    });

    let settled: { error?: { message?: string } } | undefined;
    await act(async () => {
      settled = await result.current[0]();
    });

    expect(settled?.error?.message).toBe('Not Authorized');
  });

  /** A call site that never awaits must not leave an unhandled rejection behind. */
  it('leaves nothing unhandled when the promise is not awaited', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const { result } = await renderHook(() => useLazyQuery(QUERY), {
        wrapper: wrapperFor(failing(new TypeError('Network request failed'))),
      });

      await act(async () => {
        result.current[0]();
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      });
      await new Promise((resolve) => {
        setImmediate(resolve);
      });

      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  /** Apollo Client 3 let the request finish after the screen that made it unmounted. */
  it('still resolves with the data after the component unmounts', async () => {
    let respond: (() => void) | undefined;
    const slow = new ApolloLink(
      () =>
        new Observable((observer) => {
          respond = () => {
            observer.next({ data });
            observer.complete();
          };
        }),
    );
    const { result, unmount } = await renderHook(() => useLazyQuery(QUERY), {
      wrapper: wrapperFor(slow),
    });

    let pending: Promise<unknown> | undefined;
    await act(() => {
      pending = result.current[0]();
    });
    unmount();
    respond?.();

    await expect(pending).resolves.toEqual(expect.objectContaining({ data }));
  });

  /** Apollo Client 4 cancels the first of two quick executes; Apollo Client 3 let both
   *  finish, each resolving with its own answer. */
  it('resolves both of two quick executes with their own data', async () => {
    const { result } = await renderHook(() => useLazyQuery(ITEM), {
      wrapper: wrapperFor(countingLink()),
    });

    let first: Promise<{ data?: unknown; error?: unknown }> | undefined;
    let second: Promise<{ data?: unknown; error?: unknown }> | undefined;
    await act(() => {
      first = result.current[0]({ variables: { n: 1 } });
      second = result.current[0]({ variables: { n: 2 } });
    });
    await settle();

    expect(await first).toEqual(
      expect.objectContaining({ data: { item: expect.objectContaining({ id: '1' }) } }),
    );
    expect(await second).toEqual(
      expect.objectContaining({ data: { item: expect.objectContaining({ id: '2' }) } }),
    );
  });

  /** Apollo Client 3 resolved a failed execute with the query's current result, which by
   *  then belongs to the later execute: neither data nor error. Kept as it was, not fixed,
   *  because the call sites were written against it. */
  it('resolves a failed first of two quick executes as Apollo Client 3 did', async () => {
    const failure = new TypeError('Network request failed');
    const link = new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          const n = operation.variables.n;
          const timer = setTimeout(
            () => {
              if (n === 1) {
                observer.error(failure);
                return;
              }
              observer.next({
                data: { item: { __typename: 'Item', id: '2', value: '2' } },
              });
              observer.complete();
            },
            n === 1 ? 5 : 15,
          );
          return () => clearTimeout(timer);
        }),
    );
    const { result } = await renderHook(() => useLazyQuery(ITEM), { wrapper: wrapperFor(link) });

    let first: Promise<{ data?: unknown; error?: unknown }> | undefined;
    let second: Promise<{ data?: unknown; error?: unknown }> | undefined;
    await act(() => {
      first = result.current[0]({ variables: { n: 1 } });
      second = result.current[0]({ variables: { n: 2 } });
    });
    await settle();

    expect(await first).toEqual({ data: undefined, error: undefined });
    expect(await second).toEqual(
      expect.objectContaining({ data: { item: expect.objectContaining({ id: '2' }) } }),
    );
  });

  it('hands back a promise whose retain() is the promise itself', async () => {
    const { result } = await renderHook(() => useLazyQuery(QUERY), {
      wrapper: wrapperFor(new ApolloLink(() => of({ data }))),
    });

    let pending: ReturnType<(typeof result.current)[0]> | undefined;
    await act(() => {
      pending = result.current[0]();
    });

    expect(pending?.retain()).toBe(pending);
    await act(async () => {
      await pending;
    });
  });

  /** The control: what the shim exists to undo. */
  it("differs from Apollo Client 4's own, which rejects", async () => {
    const failure = new TypeError('Network request failed');
    const { result } = await renderHook(() => useLazyQueryRejecting(QUERY), {
      wrapper: wrapperFor(failing(failure)),
    });

    await act(async () => {
      await expect(result.current[0]()).rejects.toBe(failure);
    });
  });
});

const ITEM = gql`
  query refetchProbe($n: Int!) {
    item(n: $n) {
      id
      value
    }
  }
`;

/** Answers each request after a tick, with a value that changes per request. */
const countingLink = () => {
  let calls = 0;
  return new ApolloLink(
    (operation) =>
      new Observable((observer) => {
        calls += 1;
        const value = `${operation.variables.n}.${calls}`;
        const timer = setTimeout(() => {
          observer.next({
            data: {
              item: { __typename: 'Item', id: String(operation.variables.n), value },
            },
          });
          observer.complete();
        }, 5);
        return () => clearTimeout(timer);
      }),
  );
};

const settle = async () =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 30);
    });
  });

type Seen = { loading: boolean; networkStatus: number; value?: string };

/** The states a screen renders across a refetch, consecutive repeats collapsed. */
const statesAcrossRefetch = async (
  fetchPolicy: 'cache-first' | 'cache-and-network',
  variables?: { n: number },
) => {
  const seen: Seen[] = [];
  const { result } = await renderHook(
    () => {
      const query = useQuery<{ item: { value: string } }>(ITEM, {
        variables: { n: 1 },
        fetchPolicy,
      });
      seen.push({
        loading: query.loading,
        networkStatus: query.networkStatus,
        value: query.data?.item.value,
      });
      return query;
    },
    { wrapper: wrapperFor(countingLink()) },
  );
  await settle();
  const before = seen.length;
  await act(() => {
    // Not awaited: like a tap, its state renders before the network answers.
    result.current.refetch(variables).catch(() => undefined);
  });
  await settle();
  return seen
    .slice(before - 1)
    .filter((state, i, all) => i === 0 || JSON.stringify(state) !== JSON.stringify(all[i - 1]));
};

describe('useQuery from apollo-react-hooks', () => {
  /** What pull-to-refresh spinners bound to `loading` rely on. */
  it('shows a cache-and-network refetch as loading over the cached data, as Apollo Client 3 did', async () => {
    expect(await statesAcrossRefetch('cache-and-network')).toEqual([
      { loading: false, networkStatus: 7, value: '1.1' },
      { loading: true, networkStatus: 4, value: '1.1' },
      { loading: false, networkStatus: 7, value: '1.2' },
    ]);
  });

  it('does not show a cache-first refetch', async () => {
    expect(await statesAcrossRefetch('cache-first')).toEqual([
      { loading: false, networkStatus: 7, value: '1.1' },
      { loading: false, networkStatus: 7, value: '1.2' },
    ]);
  });

  it('does not show a cache-and-network refetch with new variables', async () => {
    expect(await statesAcrossRefetch('cache-and-network', { n: 2 })).toEqual([
      { loading: false, networkStatus: 7, value: '1.1' },
      { loading: false, networkStatus: 7, value: '2.2' },
    ]);
  });
});

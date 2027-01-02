/**
 * @apollo/client/react as the generated hooks see it (codegen.yml's
 * `apolloReactHooksImportFrom`), with two differences that keep Apollo Client 3's
 * behaviour: a lazy query's promise, and the loading state of a cache-and-network refetch.
 *
 * Apollo Client 3's lazy-query `execute` never rejected. On an error it resolved with the
 * query's current result, error included, and the request ran to the end even if the
 * screen unmounted first. Apollo Client 4's rejects, and aborts on unmount. The app's
 * call sites were written for the first: some read `{ data, error }` after an `await`,
 * others never await at all. This keeps them behaving exactly as they shipped. A call site
 * moves to Apollo Client 4's promise by importing `useLazyQuery` from
 * @apollo/client/react itself.
 */

import { NetworkStatus } from '@apollo/client';
import {
  useLazyQuery as useLazyQueryRejecting,
  useQuery as useQueryQuietRefetch,
} from '@apollo/client/react';
import { useCallback, useMemo, useRef, useState } from 'react';

export * from '@apollo/client/react';

type LooseResultPromise = Promise<{ data: unknown; error?: unknown }> & {
  retain: () => unknown;
};
type LooseExecute = (...args: unknown[]) => LooseResultPromise;
type LooseObservable = { getCurrentResult: () => { data: unknown; error?: unknown } };

export const useLazyQuery = ((query: unknown, options?: unknown) => {
  const [execute, result] = (
    useLazyQueryRejecting as unknown as (
      query: unknown,
      options?: unknown,
    ) => [LooseExecute, { observable: LooseObservable }]
  )(query, options);
  const { observable } = result;

  const settledExecute = useCallback(
    (...args: unknown[]) => {
      const promise = execute(...args);
      // Keep the request running past an unmount, as Apollo Client 3 did.
      promise.retain();

      // What Apollo Client 3 resolved with: the observable's current result. When a later
      // execute has already taken over, that is the later request's state, so the failed
      // one resolves with neither data nor error, exactly as Apollo Client 3 did.
      const settled = promise.catch(() => {
        const { data, error } = observable.getCurrentResult();
        return { data, error };
      });
      return Object.assign(settled, { retain: () => settled });
    },
    [execute, observable],
  );

  return [settledExecute, result];
}) as unknown as typeof useLazyQueryRejecting;

type LooseQueryResult = {
  data?: unknown;
  loading: boolean;
  networkStatus: NetworkStatus;
  refetch: (variables?: Record<string, unknown>) => Promise<unknown>;
  observable: { options: { fetchPolicy?: string }; variables?: Record<string, unknown> };
};

const sameVariables = (
  requested: Record<string, unknown> | undefined,
  current: Record<string, unknown> | undefined,
): boolean =>
  !requested ||
  Object.keys(requested).every(
    (key) => JSON.stringify(requested[key]) === JSON.stringify(current?.[key]),
  );

/**
 * Apollo Client 3 showed a cache-and-network query's refetch: it re-emitted the cached
 * data as `loading` (networkStatus 4, refetch) until the network answered, and screens
 * bind pull-to-refresh spinners to that. Apollo Client 4 shows nothing unless
 * `notifyOnNetworkStatusChange` is on, and turning that on would also show every poll,
 * fetchMore and other refetch, which Apollo Client 3 did not. So this reports that one
 * state itself: from a same-variables refetch of a cache-and-network query until its data
 * changes or the refetch settles.
 */
export const useQuery = ((query: unknown, options?: unknown) => {
  const result = (
    useQueryQuietRefetch as unknown as (query: unknown, options?: unknown) => LooseQueryResult
  )(query, options);
  const { observable, refetch } = result;

  const [pendingRefetches, setPendingRefetches] = useState(0);
  const dataAtRefetch = useRef<unknown>(undefined);
  const latestData = useRef<unknown>(result.data);
  latestData.current = result.data;

  const refetchShowingLoading = useCallback(
    (variables?: Record<string, unknown>) => {
      const showsLoading =
        observable.options.fetchPolicy === 'cache-and-network' &&
        sameVariables(variables, observable.variables);
      if (!showsLoading) return refetch(variables);

      dataAtRefetch.current = latestData.current;
      setPendingRefetches((count) => count + 1);
      return refetch(variables).finally(() => setPendingRefetches((count) => count - 1));
    },
    [observable, refetch],
  );

  const refetching =
    pendingRefetches > 0 &&
    result.data !== undefined &&
    result.data === dataAtRefetch.current &&
    result.networkStatus === NetworkStatus.ready;

  return useMemo(
    () =>
      refetching
        ? {
            ...result,
            loading: true,
            networkStatus: NetworkStatus.refetch,
            refetch: refetchShowingLoading,
          }
        : { ...result, refetch: refetchShowingLoading },
    [result, refetching, refetchShowingLoading],
  );
}) as unknown as typeof useQueryQuietRefetch;

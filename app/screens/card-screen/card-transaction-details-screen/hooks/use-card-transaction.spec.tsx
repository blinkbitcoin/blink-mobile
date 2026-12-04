/**
 * The transaction a details screen opens, read from the app's real cache with no network,
 * as a deep link opens it on a cache restored from disk.
 */

import { ApolloClient, ApolloLink } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { createCache } from '@app/graphql/cache';
import {
  CardPaymentMethod,
  CardTransactionDetailsFragmentDoc,
  CardTransactionEnrichmentFragmentDoc,
  CardTransactionsPaginatedDocument,
  TransactionStatus,
} from '@app/graphql/generated';
import { useCardTransaction } from '@app/screens/card-screen/card-transaction-details-screen/hooks/use-card-transaction';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { EMPTY } from 'rxjs';

/** What every app version cached for a transaction. */
const CORE_FIELDS = {
  __typename: 'CardTransaction',
  id: 'tx-1',
  amount: 1234,
  currency: 'USD',
  merchantName: 'Corner Store',
  merchantCategory: 'Grocery',
  enrichedMerchantCategory: null,
  merchantCategoryCode: '5411',
  merchantCity: 'Austin',
  merchantCountry: 'US',
  status: TransactionStatus.Completed,
  createdAt: '2026-11-30T12:00:00Z',
};

/** What blink-card added later, which an older app never cached. */
const ENRICHMENT_FIELDS = {
  satsAmount: 12000,
  btcRate: 95000,
  cardLastFour: '4242',
  paymentMethod: CardPaymentMethod.Chip,
  declineReason: null,
};

const renderFromCache = (prepare: (cache: ReturnType<typeof createCache>) => void) => {
  const cache = createCache();
  prepare(cache);
  const client = new ApolloClient({ cache, link: new ApolloLink(() => EMPTY) });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <ApolloProvider client={client}>{children}</ApolloProvider>
  );
  return { cache, rendered: renderHook(() => useCardTransaction('tx-1'), { wrapper }) };
};

const renderedFrom = async (prepare: (cache: ReturnType<typeof createCache>) => void) =>
  renderFromCache(prepare).rendered;

describe('useCardTransaction', () => {
  it('opens a transaction an older app cached, with what it lacks as unknown', async () => {
    const { result } = await renderedFrom((cache) =>
      cache.restore({ 'CardTransaction:tx-1': CORE_FIELDS }),
    );

    expect(result.current.transaction).toEqual({
      ...CORE_FIELDS,
      satsAmount: null,
      btcRate: null,
      cardLastFour: null,
      paymentMethod: null,
      declineReason: null,
    });
  });

  it('reads everything blink-card sends for a transaction cached now', async () => {
    const { result } = await renderedFrom((cache) =>
      cache.restore({ 'CardTransaction:tx-1': { ...CORE_FIELDS, ...ENRICHMENT_FIELDS } }),
    );

    expect(result.current.transaction).toEqual({ ...CORE_FIELDS, ...ENRICHMENT_FIELDS });
  });

  it('finds no transaction when a field every version caches is missing', async () => {
    const { amount: _amount, ...withoutAmount } = CORE_FIELDS;
    const { result } = await renderedFrom((cache) =>
      cache.restore({ 'CardTransaction:tx-1': withoutAmount }),
    );

    expect(result.current.transaction).toBeNull();
  });

  it("finds no transaction the cache doesn't hold", async () => {
    const { result } = await renderedFrom(() => undefined);

    expect(result.current.transaction).toBeNull();
  });

  /** The list is where the details screen's transaction comes from. */
  it("reads every field from a transaction the card's list cached", async () => {
    const { result } = await renderedFrom((cache) =>
      cache.writeQuery({
        query: CardTransactionsPaginatedDocument,
        variables: { cardId: 'card-1', first: 20 },
        data: {
          cardTransactionsPaginated: {
            __typename: 'CardTransactionConnection',
            edges: [
              {
                __typename: 'CardTransactionEdge',
                cursor: 'cursor-1',
                node: { ...CORE_FIELDS, ...ENRICHMENT_FIELDS, cardId: 'card-1' },
              },
            ],
            pageInfo: {
              __typename: 'PageInfo',
              endCursor: 'cursor-1',
              hasNextPage: false,
              hasPreviousPage: false,
              startCursor: 'cursor-1',
            },
          },
        },
      }),
    );

    expect(result.current.transaction).toEqual({ ...CORE_FIELDS, ...ENRICHMENT_FIELDS });
  });

  it('picks up the transaction once it is written to the cache', async () => {
    const { cache, rendered } = renderFromCache(() => undefined);
    const { result } = await rendered;

    expect(result.current.transaction).toBeNull();

    await act(async () => {
      cache.writeFragment({
        fragment: CardTransactionDetailsFragmentDoc,
        fragmentName: 'CardTransactionDetails',
        data: CORE_FIELDS,
      });
      cache.writeFragment({
        id: 'CardTransaction:tx-1',
        fragment: CardTransactionEnrichmentFragmentDoc,
        fragmentName: 'CardTransactionEnrichment',
        data: { __typename: 'CardTransaction', ...ENRICHMENT_FIELDS },
      });
    });

    await waitFor(() =>
      expect(result.current.transaction).toEqual({ ...CORE_FIELDS, ...ENRICHMENT_FIELDS }),
    );
  });
});

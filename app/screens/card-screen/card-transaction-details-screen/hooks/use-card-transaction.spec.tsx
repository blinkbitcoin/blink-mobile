import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { CardTransactionDetailsFragmentDoc, TransactionStatus } from '@app/graphql/generated';
import { useCardTransaction } from '@app/screens/card-screen/card-transaction-details-screen/hooks/use-card-transaction';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { EMPTY } from 'rxjs';

const TRANSACTION = {
  __typename: 'CardTransaction' as const,
  id: 'txn-001',
  amount: 12.5,
  currency: 'USD',
  merchantName: 'SuperSelectos',
  merchantCategory: null,
  enrichedMerchantCategory: null,
  merchantCategoryCode: null,
  merchantCity: null,
  merchantCountry: null,
  status: TransactionStatus.Pending,
  createdAt: '2025-01-30T10:58:00.000Z',
};

const createClient = () =>
  new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(() => EMPTY),
  });

const wrapperFor = (client: ApolloClient) =>
  Object.assign(
    ({ children }: PropsWithChildren) => (
      <ApolloProvider client={client}>{children}</ApolloProvider>
    ),
    { displayName: 'ClientWrapper' },
  );

const writeTransaction = (client: ApolloClient, data: Record<string, unknown>) =>
  client.cache.writeFragment({
    fragment: CardTransactionDetailsFragmentDoc,
    fragmentName: 'CardTransactionDetails',
    data,
  });

describe('useCardTransaction', () => {
  it('returns the cached transaction when all of its fields are present', async () => {
    const client = createClient();
    writeTransaction(client, TRANSACTION);

    const { result } = await renderHook(() => useCardTransaction('txn-001'), {
      wrapper: wrapperFor(client),
    });

    expect(result.current.transaction).toEqual(TRANSACTION);
  });

  it('returns null when the transaction is not in the cache', async () => {
    const client = createClient();
    writeTransaction(client, TRANSACTION);

    const { result } = await renderHook(() => useCardTransaction('txn-unknown'), {
      wrapper: wrapperFor(client),
    });

    expect(result.current.transaction).toBeNull();
  });

  it('returns null when the cached transaction is missing a fragment field', async () => {
    const client = createClient();
    const { merchantName: _merchantName, ...partial } = TRANSACTION;
    // Silence Apollo's missing-field warning for the deliberately partial write.
    const warnSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    client.cache.writeFragment({
      fragment: CardTransactionDetailsFragmentDoc,
      fragmentName: 'CardTransactionDetails',
      data: partial as typeof TRANSACTION,
    });
    warnSpy.mockRestore();

    const { result } = await renderHook(() => useCardTransaction('txn-001'), {
      wrapper: wrapperFor(client),
    });

    expect(result.current.transaction).toBeNull();
  });

  it('picks up the transaction once it is written to the cache', async () => {
    const client = createClient();

    const { result } = await renderHook(() => useCardTransaction('txn-001'), {
      wrapper: wrapperFor(client),
    });

    expect(result.current.transaction).toBeNull();

    await act(async () => {
      writeTransaction(client, TRANSACTION);
    });

    await waitFor(() => expect(result.current.transaction).toEqual(TRANSACTION));
  });
});

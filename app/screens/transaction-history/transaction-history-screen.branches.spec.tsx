import { TransactionHistoryScreen } from '@app/screens/transaction-history/transaction-history-screen';

import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import type { TestInstance } from 'test-renderer';

jest.mock('@app/utils/run-when-idle', () => ({
  runWhenIdle: (task: () => void) => {
    task();
    return { cancel: () => {} };
  },
}));

jest.mock('@rn-vui/themed', () => ({
  makeStyles: (fn: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
    fn({ colors: { white: '#fff', black: '#000' } }),
  useTheme: () => ({ theme: { colors: { white: '#fff', black: '#000' } } }),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) =>
    React.createElement('View', { testID: 'screen' }, children),
}));

jest.mock('@app/components/wallet-summary', () => ({
  WalletSummary: () => React.createElement('View', { testID: 'wallet-summary' }),
}));

jest.mock('@app/screens/transaction-history/use-history-wallet-summary', () => ({
  useHistoryWalletSummary: (wallet: string) => ({
    wallet,
    balancePrimary: '',
    balanceLoading: false,
  }),
}));

jest.mock('@app/graphql/hide-amount-context', () => ({
  useHideAmount: () => ({ hideAmount: false }),
}));

jest.mock('@app/hooks/use-transaction-notes-to-self', () => ({
  useTransactionNotesToSelf: () => new Map(),
}));

jest.mock('@app/hooks/use-self-custodial-history-syncing', () => ({
  useSelfCustodialHistorySyncing: () => false,
}));

jest.mock('@app/screens/transaction-history/transaction-history-skeleton', () => ({
  __esModule: true,
  default: () => React.createElement('View', { testID: 'transaction-history-skeleton' }),
}));

jest.mock('@app/components/transaction-item', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    TRANSACTION_LIST_WINDOW_SIZE: 7,
    MemoizedTransactionItem: ({
      txid,
      highlight,
      testId,
      onPress,
    }: {
      txid: string;
      highlight: boolean;
      testId: string;
      onPress: (txid: string) => void;
    }) => (
      <Pressable testID={testId} onPress={() => onPress(txid)}>
        <Text>{`${txid}:${highlight ? 'highlight' : 'no-highlight'}`}</Text>
      </Pressable>
    ),
  };
});

/** One section per screen keeps the rows in pending-then-settled order without dates. */
jest.mock('@app/graphql/transactions', () => ({
  groupTransactionsByDate: ({
    pendingIncomingTxs,
    txs,
  }: {
    pendingIncomingTxs: unknown[];
    txs: unknown[];
  }) => {
    const data = [...pendingIncomingTxs, ...txs];
    return data.length ? [{ title: 'Recent', data }] : [];
  },
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, setOptions: jest.fn() }),
}));

const mockUseTransactionListQuery = jest.fn();
const mockUseWalletOverviewQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  useTransactionListForDefaultAccountQuery: (options: unknown) =>
    mockUseTransactionListQuery(options),
  useWalletOverviewScreenQuery: (options: unknown) => mockUseWalletOverviewQuery(options),
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
  TxDirection: { Receive: 'RECEIVE', Send: 'SEND' },
  TxStatus: { Pending: 'PENDING', Failure: 'FAILURE', Success: 'SUCCESS' },
}));

let mockIsAuthed = true;
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

let mockIsSelfCustodial = false;
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: mockIsSelfCustodial }),
}));

const mockSelfCustodialLoadMore = jest.fn();
const mockRefreshWallets = jest.fn();
const mockSelfCustodialState: { allTransactions: unknown[] } = { allTransactions: [] };
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({
    allTransactions: mockSelfCustodialState.allTransactions,
    loadMore: mockSelfCustodialLoadMore,
    refreshWallets: mockRefreshWallets,
  }),
}));

jest.mock('@app/self-custodial/hooks/use-self-custodial-transaction-fragments', () => ({
  useSelfCustodialTransactionFragments: (transactions: unknown[]) => transactions,
}));

type SeenState = {
  hasUnseenBtcTx: boolean;
  hasUnseenUsdTx: boolean;
  lastSeenBtcId: string;
  lastSeenUsdId: string;
  latestBtcTxId: string;
  latestUsdTxId: string;
  isNewEnoughToAnnounce: (transaction: { createdAt: number } | undefined) => boolean;
  markTxSeen: jest.Mock;
};
const mockMarkTxSeen = jest.fn();
let mockSeenState: SeenState;
const mockUseTransactionSeenState = jest.fn();
jest.mock('@app/hooks', () => ({
  useHasTransitioned: () => true,
  useTransactionSeenState: (args: unknown) => {
    mockUseTransactionSeenState(args);
    return mockSeenState;
  },
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({ feeReimbursementMemo: 'Fee Reimbursement' }),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (args: unknown) => mockToastShow(args),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { transactionsError: () => 'tx error' },
      TransactionScreen: { noTransaction: () => 'No transactions' },
    },
    locale: 'en',
  }),
}));

const BTC_WALLET = { id: 'btc-wallet', walletCurrency: 'BTC' };
const USD_WALLET = { id: 'usd-wallet', walletCurrency: 'USD' };

const tx = (overrides: Record<string, unknown>) => ({
  __typename: 'Transaction',
  status: 'SUCCESS',
  direction: 'RECEIVE',
  memo: null,
  createdAt: 1700000000,
  settlementCurrency: 'BTC',
  ...overrides,
});

type QueryOverrides = {
  edges?: unknown[];
  pending?: unknown[];
  pageInfo?: { hasNextPage: boolean; endCursor: string | null };
  loading?: boolean;
  error?: Error;
  withTransactions?: boolean;
};

const mockFetchMore = jest.fn();
const mockRefetch = jest.fn();
const queryResult = ({
  edges = [],
  pending,
  pageInfo = { hasNextPage: false, endCursor: null },
  loading = false,
  error,
  withTransactions = true,
}: QueryOverrides = {}) => ({
  data: {
    me: {
      defaultAccount: {
        id: 'account-id',
        pendingIncomingTransactions: pending,
        transactions: withTransactions ? { edges, pageInfo } : undefined,
      },
    },
  },
  previousData: undefined,
  error,
  fetchMore: mockFetchMore,
  refetch: mockRefetch,
  loading,
});

const routeWith = (params?: Record<string, unknown>) =>
  ({
    key: 'transactionHistory',
    name: 'transactionHistory',
    params,
  }) as never;

/** The one host element of the given type under the instance. */
const onlyHostOfType = (instance: TestInstance, type: string): TestInstance => {
  const found = instance.queryAll((node) => node.type === type);
  if (found.length !== 1) throw new Error(`expected one ${type}, found ${found.length}`);
  return found[0];
};

const rowText = (screen: Awaited<ReturnType<typeof render>>, index: number) =>
  onlyHostOfType(screen.getByTestId(`transaction-by-index-${index}`), 'Text').props.children;

/** The SectionList's scroll view host, which receives the list's props (onEndReached,
 *  onRefresh, refreshing) as the screen handed them. */
const sectionList = (screen: Awaited<ReturnType<typeof render>>) =>
  onlyHostOfType(screen.container, 'RCTScrollView');

describe('TransactionHistoryScreen branches', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthed = true;
    mockIsSelfCustodial = false;
    mockSelfCustodialState.allTransactions = [];
    mockSeenState = {
      hasUnseenBtcTx: false,
      hasUnseenUsdTx: false,
      lastSeenBtcId: '',
      lastSeenUsdId: '',
      latestBtcTxId: '',
      latestUsdTxId: '',
      // Past any restore cutoff: these rows are the account's own, not a replayed history.
      isNewEnoughToAnnounce: () => true,
      markTxSeen: mockMarkTxSeen,
    };
    mockUseWalletOverviewQuery.mockReturnValue({ data: undefined });
    mockUseTransactionListQuery.mockReturnValue(queryResult());
  });

  describe('wallet ids for the transaction query', () => {
    it('queries every wallet id when the route brings none and the overview has them', async () => {
      mockUseWalletOverviewQuery.mockReturnValue({
        data: { me: { defaultAccount: { wallets: [BTC_WALLET, USD_WALLET] } } },
      });

      await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockUseWalletOverviewQuery).toHaveBeenLastCalledWith({
        skip: false,
        fetchPolicy: 'cache-first',
      });
      expect(mockUseTransactionListQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({
          variables: { first: 21, walletIds: ['btc-wallet', 'usd-wallet'] },
        }),
      );
    });

    it('queries without wallet ids while the overview has no wallets', async () => {
      mockUseWalletOverviewQuery.mockReturnValue({
        data: { me: { defaultAccount: { wallets: [] } } },
      });

      await render(<TransactionHistoryScreen route={routeWith({})} />);

      expect(mockUseTransactionListQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ variables: { first: 21, walletIds: undefined } }),
      );
    });

    it('queries without wallet ids while the overview has not answered', async () => {
      await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockUseTransactionListQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ variables: { first: 21, walletIds: undefined } }),
      );
    });

    it('skips both queries when the user is not authenticated', async () => {
      mockIsAuthed = false;

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockUseWalletOverviewQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: true }),
      );
      expect(mockUseTransactionListQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: true }),
      );
      // the mocked query still returns data, so the list renders its empty state
      expect(screen.getByText('No transactions')).toBeTruthy();
    });

    it('only queries the wallets of the filtered currency', async () => {
      await render(
        <TransactionHistoryScreen
          route={routeWith({ wallets: [BTC_WALLET, USD_WALLET], currencyFilter: 'USD' })}
        />,
      );

      expect(mockUseWalletOverviewQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: true }),
      );
      expect(mockUseTransactionListQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ variables: { first: 21, walletIds: ['usd-wallet'] } }),
      );
    });
  });

  describe('query errors', () => {
    it('reports the error, shows a toast and renders nothing', async () => {
      const error = new Error('network down');
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
      mockUseTransactionListQuery.mockReturnValue(queryResult({ error }));

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(consoleError).toHaveBeenCalledWith(error);
      expect(mockReportError).toHaveBeenCalledWith('transaction-history', error);
      const { message } = mockToastShow.mock.calls[0][0];
      expect(message({ common: { transactionsError: () => 'tx error' } })).toBe('tx error');
      expect(screen.queryByTestId('screen')).toBeNull();
      consoleError.mockRestore();
    });
  });

  describe('loading state', () => {
    it('shows the skeleton while the custodial query has no transactions yet', async () => {
      mockUseTransactionListQuery.mockReturnValue(queryResult({ withTransactions: false }));

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(screen.getByTestId('transaction-history-skeleton')).toBeTruthy();
    });
  });

  describe('pagination', () => {
    const listOf = sectionList;

    it('fetches the next page after the end cursor when there is one', async () => {
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({
          edges: [{ node: tx({ id: 'a' }) }],
          pageInfo: { hasNextPage: true, endCursor: 'cursor-9' },
        }),
      );

      const screen = await render(
        <TransactionHistoryScreen route={routeWith({ wallets: [BTC_WALLET] })} />,
      );
      await act(() => listOf(screen).props.onEndReached());

      expect(mockFetchMore).toHaveBeenCalledWith({
        variables: { first: 21, walletIds: ['btc-wallet'], after: 'cursor-9' },
      });
    });

    it('does not fetch when there is no next page', async () => {
      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);
      await act(() => listOf(screen).props.onEndReached());

      expect(mockFetchMore).not.toHaveBeenCalled();
    });

    it('does not fetch when the next page has no end cursor', async () => {
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ pageInfo: { hasNextPage: true, endCursor: null } }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);
      await act(() => listOf(screen).props.onEndReached());

      expect(mockFetchMore).not.toHaveBeenCalled();
    });

    it('asks the self-custodial wallet for more instead of the custodial query', async () => {
      mockIsSelfCustodial = true;

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);
      await act(() => listOf(screen).props.onEndReached());

      expect(mockSelfCustodialLoadMore).toHaveBeenCalledTimes(1);
      expect(mockFetchMore).not.toHaveBeenCalled();
    });
  });

  describe('rows and highlighting', () => {
    it('lists pending incoming transactions before settled ones', async () => {
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({
          pending: [tx({ id: 'pending-1', status: 'PENDING' })],
          edges: [{ node: tx({ id: 'settled-1' }) }],
        }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('pending-1:no-highlight');
      expect(rowText(screen, 1)).toBe('settled-1:no-highlight');
      expect(screen.getByText('Recent')).toBeTruthy();
    });

    it('opens the detail for a pressed row and stops highlighting it', async () => {
      mockSeenState.lastSeenBtcId = 'id-1';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ edges: [{ node: tx({ id: 'id-5' }) }] }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);
      expect(rowText(screen, 0)).toBe('id-5:highlight');

      await fireEvent.press(screen.getByTestId('transaction-by-index-0'));

      expect(mockNavigate).toHaveBeenCalledWith('transactionDetail', { txid: 'id-5' });
      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
    });

    it('never highlights while loading with no seen baseline yet', async () => {
      mockSeenState.latestBtcTxId = 'id-5';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ loading: true, edges: [{ node: tx({ id: 'id-5' }) }] }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
      expect(mockMarkTxSeen).not.toHaveBeenCalled();
    });

    it('never highlights a row without a settlement currency', async () => {
      mockSeenState.lastSeenBtcId = 'id-1';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ edges: [{ node: tx({ id: 'id-5', settlementCurrency: null }) }] }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
    });

    it('never highlights a fee reimbursement, whatever its case', async () => {
      mockSeenState.lastSeenBtcId = 'id-1';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ edges: [{ node: tx({ id: 'id-5', memo: 'FEE REIMBURSEMENT' }) }] }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
    });

    it('never highlights a sent transaction', async () => {
      mockSeenState.lastSeenBtcId = 'id-1';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ edges: [{ node: tx({ id: 'id-5', direction: 'SEND' }) }] }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
    });

    it('fills in a USD baseline that arrives later, keeping the BTC one', async () => {
      mockSeenState.lastSeenBtcId = 'id-3';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({
          edges: [
            { node: tx({ id: 'id-6', settlementCurrency: 'USD' }) },
            { node: tx({ id: 'id-2', settlementCurrency: 'BTC' }) },
          ],
        }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);
      // no USD baseline yet: the USD row is compared with the latest USD id only
      expect(rowText(screen, 0)).toBe('id-6:no-highlight');

      mockSeenState = { ...mockSeenState, lastSeenUsdId: 'id-4' };
      await screen.rerender(<TransactionHistoryScreen route={routeWith()} />);

      // both baselines now set: id-6 is newer than the USD baseline and the min of both
      expect(rowText(screen, 0)).toBe('id-6:highlight');
      expect(rowText(screen, 1)).toBe('id-2:no-highlight');
    });
  });

  describe('previous data', () => {
    it('keeps showing the previous result while the new one has no data', async () => {
      const previous = queryResult({ edges: [{ node: tx({ id: 'kept-1' }) }] });
      mockUseTransactionListQuery.mockReturnValue({
        ...previous,
        data: undefined,
        previousData: previous.data,
      });

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('kept-1:no-highlight');
    });
  });

  describe('BTC baseline arriving after the USD one', () => {
    it('keeps the USD baseline and uses the older of the two for ALL', async () => {
      mockSeenState.lastSeenUsdId = 'id-2';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({
          edges: [{ node: tx({ id: 'id-6' }) }, { node: tx({ id: 'id-3' }) }],
        }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);
      mockSeenState = { ...mockSeenState, lastSeenBtcId: 'id-4' };
      await screen.rerender(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-6:highlight');
      expect(rowText(screen, 1)).toBe('id-3:no-highlight');
    });
  });

  describe('refreshing', () => {
    it('refetches the custodial query on pull to refresh', async () => {
      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      await act(async () => {
        await sectionList(screen).props.onRefresh();
      });

      expect(mockRefetch).toHaveBeenCalledTimes(1);
      expect(mockRefreshWallets).not.toHaveBeenCalled();
    });

    it('refreshes the self-custodial wallets and shows refreshing until they settle', async () => {
      mockIsSelfCustodial = true;
      let finishRefresh: () => void = () => {};
      mockRefreshWallets.mockReturnValue(
        new Promise<void>((resolve) => {
          finishRefresh = resolve;
        }),
      );

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);
      const list = () => sectionList(screen);
      expect(list().props.refreshing).toBe(false);

      let refresh: Promise<void> = Promise.resolve();
      await act(() => {
        refresh = list().props.onRefresh();
      });
      expect(list().props.refreshing).toBe(true);

      await act(async () => {
        finishRefresh();
        await refresh;
      });
      expect(list().props.refreshing).toBe(false);
      expect(mockRefetch).not.toHaveBeenCalled();
    });
  });

  describe('self-custodial rows', () => {
    const fragment = (id: string, currency: string, createdAt: number) =>
      tx({ id, settlementCurrency: currency, createdAt });

    beforeEach(() => {
      mockIsSelfCustodial = true;
      mockSelfCustodialState.allTransactions = [
        { ...fragment('sc-pending', 'BTC', 7), status: 'PENDING' },
        fragment('sc-btc-old', 'BTC', 1),
        fragment('sc-btc-new', 'BTC', 5),
        fragment('sc-usd-old', 'USD', 2),
        fragment('sc-usd-new', 'USD', 6),
      ];
      mockSeenState.lastSeenBtcId = 'sc-btc-old';
      mockSeenState.lastSeenUsdId = 'sc-usd-old';
    });

    it("lists pending first and highlights what is newer than each currency's baseline", async () => {
      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect([0, 1, 2, 3, 4].map((index) => rowText(screen, index))).toEqual([
        'sc-pending:highlight',
        'sc-btc-old:no-highlight',
        'sc-btc-new:highlight',
        'sc-usd-old:no-highlight',
        'sc-usd-new:highlight',
      ]);
    });

    it('shows only the filtered currency', async () => {
      const screen = await render(
        <TransactionHistoryScreen route={routeWith({ currencyFilter: 'USD' })} />,
      );

      expect(rowText(screen, 0)).toBe('sc-usd-old:no-highlight');
      expect(rowText(screen, 1)).toBe('sc-usd-new:highlight');
      expect(screen.queryByTestId('transaction-by-index-2')).toBeNull();
    });
  });

  describe('marking transactions seen', () => {
    it('marks only the filtered currency when filtering BTC', async () => {
      mockSeenState.hasUnseenBtcTx = true;
      mockSeenState.hasUnseenUsdTx = true;

      await render(<TransactionHistoryScreen route={routeWith({ currencyFilter: 'BTC' })} />);

      expect(mockMarkTxSeen).toHaveBeenCalledWith('BTC');
      expect(mockMarkTxSeen).not.toHaveBeenCalledWith('USD');
    });

    it('marks only the filtered currency when filtering USD', async () => {
      mockSeenState.hasUnseenBtcTx = true;
      mockSeenState.hasUnseenUsdTx = true;

      await render(<TransactionHistoryScreen route={routeWith({ currencyFilter: 'USD' })} />);

      expect(mockMarkTxSeen).toHaveBeenCalledWith('USD');
      expect(mockMarkTxSeen).not.toHaveBeenCalledWith('BTC');
    });

    it('marks both currencies when showing all', async () => {
      mockSeenState.hasUnseenBtcTx = true;
      mockSeenState.hasUnseenUsdTx = true;

      await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockMarkTxSeen).toHaveBeenCalledWith('BTC');
      expect(mockMarkTxSeen).toHaveBeenCalledWith('USD');
    });

    it('passes an empty account id while there is no query data at all', async () => {
      mockUseTransactionListQuery.mockReturnValue({
        ...queryResult(),
        data: undefined,
      });

      const screen = await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(screen.getByTestId('transaction-history-skeleton')).toBeTruthy();
      expect(mockUseTransactionSeenState).toHaveBeenLastCalledWith(
        expect.objectContaining({ accountId: '' }),
      );
    });

    it('passes the account id from the query to the seen state', async () => {
      await render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockUseTransactionSeenState).toHaveBeenLastCalledWith(
        expect.objectContaining({ accountId: 'account-id', isSelfCustodial: false }),
      );
    });
  });
});

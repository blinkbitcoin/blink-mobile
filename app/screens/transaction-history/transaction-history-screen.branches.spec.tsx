import { TransactionHistoryScreen } from '@app/screens/transaction-history/transaction-history-screen';

import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { SectionList } from 'react-native';

jest.mock('@app/utils/run-when-idle', () => ({
  runWhenIdle: (task: () => void) => {
    task();
    return { cancel: () => {} };
  },
}));

jest.mock('@rn-vui/themed', () => ({
  makeStyles: (fn: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
    fn({ colors: { white: '#fff', black: '#000' } }),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) =>
    React.createElement('View', { testID: 'screen' }, children),
}));

const mockDropdownProps = jest.fn();
jest.mock('@app/components/wallet-filter-dropdown', () => ({
  WalletFilterDropdown: (props: Record<string, unknown>) => {
    mockDropdownProps(props);
    return React.createElement('View', { testID: 'wallet-filter-dropdown' });
  },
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
  useNavigation: () => ({ navigate: mockNavigate }),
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

const rowText = (screen: ReturnType<typeof render>, index: number) =>
  screen
    .getByTestId(`transaction-by-index-${index}`)
    .findByType(jest.requireActual('react-native').Text).props.children;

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
      markTxSeen: mockMarkTxSeen,
    };
    mockUseWalletOverviewQuery.mockReturnValue({ data: undefined });
    mockUseTransactionListQuery.mockReturnValue(queryResult());
  });

  describe('wallet ids for the transaction query', () => {
    it('queries every wallet id when the route brings none and the overview has them', () => {
      mockUseWalletOverviewQuery.mockReturnValue({
        data: { me: { defaultAccount: { wallets: [BTC_WALLET, USD_WALLET] } } },
      });

      render(<TransactionHistoryScreen route={routeWith()} />);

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

    it('queries without wallet ids while the overview has no wallets', () => {
      mockUseWalletOverviewQuery.mockReturnValue({
        data: { me: { defaultAccount: { wallets: [] } } },
      });

      render(<TransactionHistoryScreen route={routeWith({})} />);

      expect(mockUseTransactionListQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ variables: { first: 21, walletIds: undefined } }),
      );
    });

    it('queries without wallet ids while the overview has not answered', () => {
      render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockUseTransactionListQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ variables: { first: 21, walletIds: undefined } }),
      );
    });

    it('skips both queries when the user is not authenticated', () => {
      mockIsAuthed = false;

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockUseWalletOverviewQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: true }),
      );
      expect(mockUseTransactionListQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: true }),
      );
      // the mocked query still returns data, so the list renders its empty state
      expect(screen.getByText('No transactions')).toBeTruthy();
    });

    it('only queries the wallets of the filtered currency', () => {
      render(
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
    it('reports the error, shows a toast and renders nothing', () => {
      const error = new Error('network down');
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
      mockUseTransactionListQuery.mockReturnValue(queryResult({ error }));

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(consoleError).toHaveBeenCalledWith(error);
      expect(mockReportError).toHaveBeenCalledWith('transaction-history', error);
      const { message } = mockToastShow.mock.calls[0][0];
      expect(message({ common: { transactionsError: () => 'tx error' } })).toBe('tx error');
      expect(screen.queryByTestId('screen')).toBeNull();
      consoleError.mockRestore();
    });
  });

  describe('loading state', () => {
    it('shows the skeleton while the custodial query has no transactions yet', () => {
      mockUseTransactionListQuery.mockReturnValue(queryResult({ withTransactions: false }));

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(screen.getByTestId('transaction-history-skeleton')).toBeTruthy();
    });
  });

  describe('pagination', () => {
    const listOf = (screen: ReturnType<typeof render>) => screen.UNSAFE_getByType(SectionList);

    it('fetches the next page after the end cursor when there is one', () => {
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({
          edges: [{ node: tx({ id: 'a' }) }],
          pageInfo: { hasNextPage: true, endCursor: 'cursor-9' },
        }),
      );

      const screen = render(
        <TransactionHistoryScreen route={routeWith({ wallets: [BTC_WALLET] })} />,
      );
      act(() => listOf(screen).props.onEndReached());

      expect(mockFetchMore).toHaveBeenCalledWith({
        variables: { first: 21, walletIds: ['btc-wallet'], after: 'cursor-9' },
      });
    });

    it('does not fetch when there is no next page', () => {
      const screen = render(<TransactionHistoryScreen route={routeWith()} />);
      act(() => listOf(screen).props.onEndReached());

      expect(mockFetchMore).not.toHaveBeenCalled();
    });

    it('does not fetch when the next page has no end cursor', () => {
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ pageInfo: { hasNextPage: true, endCursor: null } }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);
      act(() => listOf(screen).props.onEndReached());

      expect(mockFetchMore).not.toHaveBeenCalled();
    });

    it('asks the self-custodial wallet for more instead of the custodial query', () => {
      mockIsSelfCustodial = true;

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);
      act(() => listOf(screen).props.onEndReached());

      expect(mockSelfCustodialLoadMore).toHaveBeenCalledTimes(1);
      expect(mockFetchMore).not.toHaveBeenCalled();
    });
  });

  describe('rows and highlighting', () => {
    it('lists pending incoming transactions before settled ones', () => {
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({
          pending: [tx({ id: 'pending-1', status: 'PENDING' })],
          edges: [{ node: tx({ id: 'settled-1' }) }],
        }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('pending-1:no-highlight');
      expect(rowText(screen, 1)).toBe('settled-1:no-highlight');
      expect(screen.getByText('Recent')).toBeTruthy();
    });

    it('opens the detail for a pressed row and stops highlighting it', () => {
      mockSeenState.lastSeenBtcId = 'id-1';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ edges: [{ node: tx({ id: 'id-5' }) }] }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);
      expect(rowText(screen, 0)).toBe('id-5:highlight');

      fireEvent.press(screen.getByTestId('transaction-by-index-0'));

      expect(mockNavigate).toHaveBeenCalledWith('transactionDetail', { txid: 'id-5' });
      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
    });

    it('never highlights while loading with no seen baseline yet', () => {
      mockSeenState.latestBtcTxId = 'id-5';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ loading: true, edges: [{ node: tx({ id: 'id-5' }) }] }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
      expect(mockMarkTxSeen).not.toHaveBeenCalled();
    });

    it('never highlights a row without a settlement currency', () => {
      mockSeenState.lastSeenBtcId = 'id-1';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ edges: [{ node: tx({ id: 'id-5', settlementCurrency: null }) }] }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
    });

    it('never highlights a fee reimbursement, whatever its case', () => {
      mockSeenState.lastSeenBtcId = 'id-1';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ edges: [{ node: tx({ id: 'id-5', memo: 'FEE REIMBURSEMENT' }) }] }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
    });

    it('never highlights a sent transaction', () => {
      mockSeenState.lastSeenBtcId = 'id-1';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({ edges: [{ node: tx({ id: 'id-5', direction: 'SEND' }) }] }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-5:no-highlight');
    });

    it('fills in a USD baseline that arrives later, keeping the BTC one', () => {
      mockSeenState.lastSeenBtcId = 'id-3';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({
          edges: [
            { node: tx({ id: 'id-6', settlementCurrency: 'USD' }) },
            { node: tx({ id: 'id-2', settlementCurrency: 'BTC' }) },
          ],
        }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);
      // no USD baseline yet: the USD row is compared with the latest USD id only
      expect(rowText(screen, 0)).toBe('id-6:no-highlight');

      mockSeenState = { ...mockSeenState, lastSeenUsdId: 'id-4' };
      screen.rerender(<TransactionHistoryScreen route={routeWith()} />);

      // both baselines now set: id-6 is newer than the USD baseline and the min of both
      expect(rowText(screen, 0)).toBe('id-6:highlight');
      expect(rowText(screen, 1)).toBe('id-2:no-highlight');
    });
  });

  describe('previous data', () => {
    it('keeps showing the previous result while the new one has no data', () => {
      const previous = queryResult({ edges: [{ node: tx({ id: 'kept-1' }) }] });
      mockUseTransactionListQuery.mockReturnValue({
        ...previous,
        data: undefined,
        previousData: previous.data,
      });

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('kept-1:no-highlight');
    });
  });

  describe('BTC baseline arriving after the USD one', () => {
    it('keeps the USD baseline and uses the older of the two for ALL', () => {
      mockSeenState.lastSeenUsdId = 'id-2';
      mockUseTransactionListQuery.mockReturnValue(
        queryResult({
          edges: [{ node: tx({ id: 'id-6' }) }, { node: tx({ id: 'id-3' }) }],
        }),
      );

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);
      mockSeenState = { ...mockSeenState, lastSeenBtcId: 'id-4' };
      screen.rerender(<TransactionHistoryScreen route={routeWith()} />);

      expect(rowText(screen, 0)).toBe('id-6:highlight');
      expect(rowText(screen, 1)).toBe('id-3:no-highlight');
    });
  });

  describe('refreshing', () => {
    it('refetches the custodial query on pull to refresh', async () => {
      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      await act(async () => {
        await screen.UNSAFE_getByType(SectionList).props.onRefresh();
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

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);
      const list = () => screen.UNSAFE_getByType(SectionList);
      expect(list().props.refreshing).toBe(false);

      let refresh: Promise<void> = Promise.resolve();
      act(() => {
        refresh = list().props.onRefresh();
      });
      expect(list().props.refreshing).toBe(true);
      expect(mockDropdownProps).toHaveBeenLastCalledWith(
        expect.objectContaining({ loading: true }),
      );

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

    it("lists pending first and highlights what is newer than each currency's baseline", () => {
      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect([0, 1, 2, 3, 4].map((index) => rowText(screen, index))).toEqual([
        'sc-pending:highlight',
        'sc-btc-old:no-highlight',
        'sc-btc-new:highlight',
        'sc-usd-old:no-highlight',
        'sc-usd-new:highlight',
      ]);
    });

    it('shows only the filtered currency', () => {
      const screen = render(
        <TransactionHistoryScreen route={routeWith({ currencyFilter: 'USD' })} />,
      );

      expect(rowText(screen, 0)).toBe('sc-usd-old:no-highlight');
      expect(rowText(screen, 1)).toBe('sc-usd-new:highlight');
      expect(screen.queryByTestId('transaction-by-index-2')).toBeNull();
    });
  });

  describe('marking transactions seen', () => {
    it('marks only the filtered currency when filtering BTC', () => {
      mockSeenState.hasUnseenBtcTx = true;
      mockSeenState.hasUnseenUsdTx = true;

      render(<TransactionHistoryScreen route={routeWith({ currencyFilter: 'BTC' })} />);

      expect(mockMarkTxSeen).toHaveBeenCalledWith('BTC');
      expect(mockMarkTxSeen).not.toHaveBeenCalledWith('USD');
    });

    it('marks only the filtered currency when filtering USD', () => {
      mockSeenState.hasUnseenBtcTx = true;
      mockSeenState.hasUnseenUsdTx = true;

      render(<TransactionHistoryScreen route={routeWith({ currencyFilter: 'USD' })} />);

      expect(mockMarkTxSeen).toHaveBeenCalledWith('USD');
      expect(mockMarkTxSeen).not.toHaveBeenCalledWith('BTC');
    });

    it('marks both currencies when showing all', () => {
      mockSeenState.hasUnseenBtcTx = true;
      mockSeenState.hasUnseenUsdTx = true;

      render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockMarkTxSeen).toHaveBeenCalledWith('BTC');
      expect(mockMarkTxSeen).toHaveBeenCalledWith('USD');
    });

    it('passes an empty account id while there is no query data at all', () => {
      mockUseTransactionListQuery.mockReturnValue({
        ...queryResult(),
        data: undefined,
      });

      const screen = render(<TransactionHistoryScreen route={routeWith()} />);

      expect(screen.getByTestId('transaction-history-skeleton')).toBeTruthy();
      expect(mockUseTransactionSeenState).toHaveBeenLastCalledWith(
        expect.objectContaining({ accountId: '' }),
      );
    });

    it('passes the account id from the query to the seen state', () => {
      render(<TransactionHistoryScreen route={routeWith()} />);

      expect(mockUseTransactionSeenState).toHaveBeenLastCalledWith(
        expect.objectContaining({ accountId: 'account-id', isSelfCustodial: false }),
      );
    });
  });
});

import { gql } from '@apollo/client';
import { Screen } from '@app/components/screen';
import {
  MemoizedTransactionItem,
  TRANSACTION_LIST_WINDOW_SIZE,
} from '@app/components/transaction-item';
import { WalletSummary } from '@app/components/wallet-summary';
import type { WalletSwitchValue as WalletValues } from '@app/components/wallet-switch';
import { useRemoteConfig } from '@app/config/feature-flags-context';
import { shouldHighlightById } from '@app/custodial/mappers/transaction-highlight';
import {
  type TransactionFragment,
  TxDirection,
  TxStatus,
  useTransactionListForDefaultAccountQuery,
  useWalletOverviewScreenQuery,
  WalletCurrency,
} from '@app/graphql/generated';
import { useHideAmount } from '@app/graphql/hide-amount-context';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { groupTransactionsByDate } from '@app/graphql/transactions';
import { useHasTransitioned, useTransactionSeenState } from '@app/hooks';
import { useActiveWallet } from '@app/hooks/use-active-wallet';
import { useSelfCustodialHistorySyncing } from '@app/hooks/use-self-custodial-history-syncing';
import { useTransactionNotesToSelf } from '@app/hooks/use-transaction-notes-to-self';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { fonts } from '@app/rne-theme/fonts';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { useSelfCustodialTransactionFragments } from '@app/self-custodial/hooks/use-self-custodial-transaction-fragments';
import {
  type HighlightBaseline,
  resolveHighlightBaseline,
  shouldHighlightByTimestamp,
} from '@app/self-custodial/mappers/transaction-highlight';
import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { NO_TRANSACTIONS } from '@app/types/transaction';
import { reportError } from '@app/utils/error-logging';
import { runWhenIdle } from '@app/utils/run-when-idle';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, useTheme } from '@rn-vui/themed';
import * as React from 'react';
import {
  ActivityIndicator,
  SectionList,
  type SectionListRenderItemInfo,
  Text,
  View,
} from 'react-native';
import { toastShow } from '../../utils/toast';

import type { SectionTransactions } from './index.types';
import TransactionHistorySkeleton from './transaction-history-skeleton';
import { useHistoryWalletSummary } from './use-history-wallet-summary';

gql`
  query transactionListForDefaultAccount(
    $first: Int
    $after: String
    $walletIds: [WalletId!]
  ) {
    me {
      id
      defaultAccount {
        id
        pendingIncomingTransactions {
          ...Transaction
        }
        transactions(first: $first, after: $after, walletIds: $walletIds) {
          ...TransactionList
        }
      }
    }
  }
`;

const INITIAL_ITEMS_TO_RENDER = 14;
const RENDER_BATCH_SIZE = 14;
const QUERY_BATCH_SIZE = INITIAL_ITEMS_TO_RENDER * 1.5;

const keyExtractor = (item: TransactionFragment) => item.id;

type TransactionHistoryScreenProps = {
  route: RouteProp<RootStackParamList, 'transactionHistory'>;
};

export const TransactionHistoryScreen: React.FC<TransactionHistoryScreenProps> = ({ route }) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL, locale } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { hideAmount } = useHideAmount();
  const [selectedWallet, setSelectedWallet] = React.useState<WalletValues>(
    route.params?.currencyFilter ?? 'ALL',
  );
  const walletSummary = useHistoryWalletSummary(selectedWallet);
  const walletFilter = walletSummary.wallet;
  const notesToSelf = useTransactionNotesToSelf();

  const isAuthed = useIsAuthed();
  const activeWallet = useActiveWallet();
  const {
    allTransactions: selfCustodialAllTransactions,
    loadMore: selfCustodialLoadMore,
    refreshWallets: refreshSelfCustodialWallets,
  } = useSelfCustodialWallet();
  const [selfCustodialRefreshing, setSelfCustodialRefreshing] = React.useState(false);
  const { feeReimbursementMemo } = useRemoteConfig();
  const hasTransitioned = useHasTransitioned();
  const selfCustodialHistorySyncing = useSelfCustodialHistorySyncing();

  const [deferQueries, setDeferQueries] = React.useState(true);

  React.useEffect(() => {
    const task = runWhenIdle(() => {
      setDeferQueries(false);
    });
    return () => task.cancel();
  }, []);

  const hasRouteWallets = (route.params?.wallets?.length ?? 0) > 0;

  const [availableWallets, setAvailableWallets] = React.useState<
    readonly { id: string; walletCurrency: WalletCurrency }[]
  >(route.params?.wallets ?? []);

  const { data: walletOverviewData } = useWalletOverviewScreenQuery({
    skip: !isAuthed || hasRouteWallets || deferQueries,
    fetchPolicy: 'cache-first',
  });

  const walletIdsByCurrency = React.useMemo(() => {
    if (!availableWallets.length) return undefined;

    if (walletFilter === 'ALL') {
      return availableWallets.map((w) => w.id);
    }

    return availableWallets.filter((w) => w.walletCurrency === walletFilter).map((w) => w.id);
  }, [availableWallets, walletFilter]);

  const { data, previousData, error, fetchMore, refetch, loading } =
    useTransactionListForDefaultAccountQuery({
      skip: !isAuthed || deferQueries,
      fetchPolicy: 'cache-and-network',
      returnPartialData: true,
      variables: {
        first: QUERY_BATCH_SIZE,
        walletIds: walletIdsByCurrency,
      },
    });

  const dataToRender = data ?? previousData;

  React.useEffect(() => {
    if (availableWallets.length) return;
    if (deferQueries) return;

    const queryWallets = walletOverviewData?.me?.defaultAccount?.wallets ?? [];
    if (queryWallets.length === 0) return;

    // oxlint-disable-next-line react/set-state-in-effect -- deriving the wallets during render would drop the committed render that queries transactions without wallet ids before the overview arrives, changing the network calls made
    setAvailableWallets(queryWallets);
  }, [availableWallets.length, walletOverviewData?.me?.defaultAccount?.wallets, deferQueries]);

  const accountId = dataToRender?.me?.defaultAccount?.id;
  const pendingIncomingTransactions = dataToRender?.me?.defaultAccount?.pendingIncomingTransactions;
  const transactions = dataToRender?.me?.defaultAccount?.transactions;

  const selfCustodialSourceTransactions = React.useMemo(
    () => (activeWallet.isSelfCustodial ? selfCustodialAllTransactions : NO_TRANSACTIONS),
    [activeWallet.isSelfCustodial, selfCustodialAllTransactions],
  );

  const allSelfCustodialFragments = useSelfCustodialTransactionFragments(
    selfCustodialSourceTransactions,
  );

  const selfCustodialFragments = React.useMemo(() => {
    if (walletFilter === 'ALL') return allSelfCustodialFragments;
    return allSelfCustodialFragments.filter((tx) => tx.settlementCurrency === walletFilter);
  }, [allSelfCustodialFragments, walletFilter]);

  const selfCustodialSettled = React.useMemo(
    () => selfCustodialFragments.filter((tx) => tx.status !== TxStatus.Pending),
    [selfCustodialFragments],
  );

  const selfCustodialPending = React.useMemo(
    () => selfCustodialFragments.filter((tx) => tx.status === TxStatus.Pending),
    [selfCustodialFragments],
  );

  const settledTxs = React.useMemo(() => {
    if (activeWallet.isSelfCustodial) return selfCustodialSettled;
    return transactions?.edges?.map((e) => e.node) ?? [];
  }, [activeWallet.isSelfCustodial, selfCustodialSettled, transactions]);

  const pendingTxs = React.useMemo<TransactionFragment[]>(() => {
    if (activeWallet.isSelfCustodial) return selfCustodialPending;
    return pendingIncomingTransactions ? [...pendingIncomingTransactions] : [];
  }, [activeWallet.isSelfCustodial, selfCustodialPending, pendingIncomingTransactions]);

  const sections = React.useMemo(
    () =>
      groupTransactionsByDate({
        pendingIncomingTxs: pendingTxs,
        txs: settledTxs,
        LL,
        locale,
      }),
    [pendingTxs, settledTxs, LL, locale],
  );

  const allTransactions = React.useMemo(() => {
    const transactions: TransactionFragment[] = [];
    transactions.push(...pendingTxs);
    transactions.push(...settledTxs);
    return transactions;
  }, [pendingTxs, settledTxs]);

  const {
    hasUnseenBtcTx,
    hasUnseenUsdTx,
    lastSeenBtcId,
    lastSeenUsdId,
    latestBtcTxId,
    latestUsdTxId,
    isNewEnoughToAnnounce,
    markTxSeen,
  } = useTransactionSeenState({
    accountId: accountId || '',
    isSelfCustodial: activeWallet.isSelfCustodial,
    transactions: allTransactions,
  });

  const [seenTxIds, setSeenTxIds] = React.useState<Set<string>>(new Set());

  const [highlightBaselineLastSeen, setHighlightBaselineLastSeen] = React.useState<{
    btcId: string;
    usdId: string;
  } | null>(() => {
    if (lastSeenBtcId || lastSeenUsdId) {
      return { btcId: lastSeenBtcId, usdId: lastSeenUsdId };
    }
    return null;
  });

  // Capture the baseline once loading settles, and fill in a currency whose
  // last-seen id arrives later. Adjusted during render rather than in an effect;
  // each branch converges, so the update runs at most once per change.
  if (!loading) {
    if (highlightBaselineLastSeen === null) {
      setHighlightBaselineLastSeen({ btcId: lastSeenBtcId, usdId: lastSeenUsdId });
    } else if (!activeWallet.isSelfCustodial) {
      /** Only the custodial cache read can land after the first render, so only it fills
       *  in an id the baseline is missing. The device store is there from the start: an
       *  empty id is that baseline, and a later one could only be this screen's own mark. */
      const missingBtc = !highlightBaselineLastSeen.btcId && lastSeenBtcId;
      const missingUsd = !highlightBaselineLastSeen.usdId && lastSeenUsdId;

      if (missingBtc || missingUsd) {
        setHighlightBaselineLastSeen({
          btcId: missingBtc ? lastSeenBtcId : highlightBaselineLastSeen.btcId,
          usdId: missingUsd ? lastSeenUsdId : highlightBaselineLastSeen.usdId,
        });
      }
    }
  }

  const lastSeenIdForAll = React.useMemo(() => {
    if (!highlightBaselineLastSeen?.btcId || !highlightBaselineLastSeen?.usdId) return '';

    // biome-ignore lint/complexity/useMathMinMax: the ids are strings compared lexicographically; Math.min would coerce them to numbers (NaN)
    return highlightBaselineLastSeen.btcId < highlightBaselineLastSeen.usdId
      ? highlightBaselineLastSeen.btcId
      : highlightBaselineLastSeen.usdId;
  }, [highlightBaselineLastSeen]);

  const lastSeenCreatedAt = React.useMemo<HighlightBaseline>(() => {
    if (!activeWallet.isSelfCustodial) return { btc: null, usd: null };

    return resolveHighlightBaseline({
      fragments: allSelfCustodialFragments,
      baselineBtcId: highlightBaselineLastSeen?.btcId,
      baselineUsdId: highlightBaselineLastSeen?.usdId,
    });
  }, [activeWallet.isSelfCustodial, allSelfCustodialFragments, highlightBaselineLastSeen]);

  const shouldHighlightTransactionId = React.useCallback(
    ({
      txId,
      createdAt,
      settlementCurrency,
      memo,
      direction,
    }: {
      txId: string;
      createdAt: number;
      settlementCurrency?: WalletCurrency | null;
      memo?: string | null;
      direction?: TxDirection | null;
    }) => {
      if (seenTxIds.has(txId)) return false;
      if (!highlightBaselineLastSeen) return false;
      if (!settlementCurrency) return false;
      if (memo?.toLowerCase() === feeReimbursementMemo.toLowerCase()) return false;
      if (direction !== TxDirection.Receive) return false;

      const latestTxIdForCurrency =
        settlementCurrency === WalletCurrency.Btc ? latestBtcTxId : latestUsdTxId;

      if (activeWallet.isSelfCustodial) {
        if (!isNewEnoughToAnnounce({ createdAt })) return false;
        return shouldHighlightByTimestamp({
          createdAt,
          baselineCreatedAt:
            settlementCurrency === WalletCurrency.Btc
              ? lastSeenCreatedAt.btc
              : lastSeenCreatedAt.usd,
          isLatestForCurrency: txId === latestTxIdForCurrency,
        });
      }

      return shouldHighlightById({
        txId,
        settlementCurrency,
        walletFilter,
        baselineBtcId: highlightBaselineLastSeen.btcId,
        baselineUsdId: highlightBaselineLastSeen.usdId,
        lastSeenIdForAll,
        latestTxIdForCurrency,
      });
    },
    [
      walletFilter,
      highlightBaselineLastSeen,
      lastSeenIdForAll,
      seenTxIds,
      feeReimbursementMemo,
      latestBtcTxId,
      latestUsdTxId,
      activeWallet.isSelfCustodial,
      lastSeenCreatedAt,
      isNewEnoughToAnnounce,
    ],
  );

  React.useEffect(() => {
    if (loading) return;
    if (!highlightBaselineLastSeen) return;

    if (walletFilter === 'ALL') {
      if (hasUnseenBtcTx) markTxSeen(WalletCurrency.Btc);
      if (hasUnseenUsdTx) markTxSeen(WalletCurrency.Usd);
      return;
    }

    if (walletFilter === WalletCurrency.Btc && hasUnseenBtcTx) {
      markTxSeen(WalletCurrency.Btc);
    }

    if (walletFilter === WalletCurrency.Usd && hasUnseenUsdTx) {
      markTxSeen(WalletCurrency.Usd);
    }
  }, [
    loading,
    highlightBaselineLastSeen,
    walletFilter,
    hasUnseenBtcTx,
    hasUnseenUsdTx,
    markTxSeen,
  ]);

  const handleItemPress = React.useCallback(
    (txid: string) => {
      navigation.navigate('transactionDetail', { txid });
      runWhenIdle(() => {
        setSeenTxIds((prev) => new Set(prev).add(txid));
      });
    },
    [navigation],
  );

  // A highlighted row bounces once per visit. Switching the wallet rebuilds the sections and
  // remounts the rows, which would otherwise bounce the newest transaction again.
  const bouncedTxIdsRef = React.useRef<Set<string>>(new Set());

  const renderItem = React.useCallback(
    ({
      item,
      index,
      section,
    }: SectionListRenderItemInfo<TransactionFragment, SectionTransactions>) => {
      const highlight = shouldHighlightTransactionId({
        txId: item.id,
        createdAt: item.createdAt,
        settlementCurrency: item.settlementCurrency,
        memo: item.memo,
        direction: item.direction,
      });
      const bounce = !bouncedTxIdsRef.current.has(item.id);
      if (highlight) bouncedTxIdsRef.current.add(item.id);

      return (
        <MemoizedTransactionItem
          key={`txn-${item.id}`}
          variant="card"
          isFirst={index === 0}
          isLast={index === section.data.length - 1}
          txid={item.id}
          subtitle
          testId={`transaction-by-index-${index}`}
          highlight={highlight}
          bounce={bounce}
          noteToSelf={notesToSelf.get(item.id)}
          onPress={handleItemPress}
        />
      );
    },
    [shouldHighlightTransactionId, handleItemPress, notesToSelf],
  );

  const renderSectionHeader = React.useCallback(
    ({ section: { title } }: { section: { title: string } }) => (
      <View style={styles.sectionHeaderContainer}>
        <Text maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER} style={styles.sectionHeaderText}>
          {title}
        </Text>
      </View>
    ),
    [styles.sectionHeaderContainer, styles.sectionHeaderText],
  );

  if (error) {
    // biome-ignore lint/suspicious/noConsole: intentional error diagnostic alongside reportError; a spec pins it
    console.error(error);
    reportError('transaction-history', error);
    toastShow({
      message: (translations) => translations.common.transactionsError(),
      LL,
    });
    return null;
  }

  const refreshing = activeWallet.isSelfCustodial ? selfCustodialRefreshing : loading;

  // An empty list is "still loading" until the history has arrived: after a reinstall the
  // self-custodial wallet syncs from scratch for several seconds first.
  const historyLoading = activeWallet.isSelfCustodial ? selfCustodialHistorySyncing : loading;

  const selfCustodialSettling = activeWallet.isSelfCustodial && !hasTransitioned;

  const showLoadingSkeleton =
    deferQueries || (!transactions && !activeWallet.isSelfCustodial) || selfCustodialSettling;

  const { nextWallet } = walletSummary;

  const topBar = (
    <View style={styles.topBar}>
      <WalletSummary
        currency={walletFilter}
        balancePrimary={walletSummary.balancePrimary}
        balanceSecondary={walletSummary.balanceSecondary}
        balanceHidden={hideAmount}
        balanceLoading={walletSummary.balanceLoading}
        onSwitch={nextWallet ? () => setSelectedWallet(nextWallet) : undefined}
        switchTo={nextWallet}
      />
    </View>
  );

  if (showLoadingSkeleton) {
    return (
      <Screen>
        {topBar}
        <View style={styles.skeletonWrapper}>
          <TransactionHistorySkeleton />
        </View>
      </Screen>
    );
  }

  const fetchNextTransactionsPage = () => {
    if (activeWallet.isSelfCustodial) {
      selfCustodialLoadMore();
      return;
    }

    const pageInfo = transactions?.pageInfo;
    if (!pageInfo?.hasNextPage || !pageInfo.endCursor) return;

    fetchMore({
      variables: {
        first: QUERY_BATCH_SIZE,
        walletIds: walletIdsByCurrency,
        after: pageInfo.endCursor,
      },
    });
  };

  const handleRefresh = async () => {
    if (!activeWallet.isSelfCustodial) {
      refetch();
      return;
    }
    setSelfCustodialRefreshing(true);
    try {
      await refreshSelfCustodialWallets();
    } finally {
      setSelfCustodialRefreshing(false);
    }
  };

  return (
    <Screen>
      {topBar}
      <View style={styles.list}>
        <SectionList
          contentContainerStyle={styles.listContent}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          maxToRenderPerBatch={RENDER_BATCH_SIZE}
          initialNumToRender={INITIAL_ITEMS_TO_RENDER}
          windowSize={TRANSACTION_LIST_WINDOW_SIZE}
          renderItem={renderItem}
          renderSectionHeader={renderSectionHeader}
          ListEmptyComponent={
            historyLoading ? (
              <View style={styles.activityIndicatorView} testID="transaction-history-loading">
                <ActivityIndicator size="large" color={colors.accent} />
              </View>
            ) : (
              <View style={styles.noTransactionView}>
                <Text
                  maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
                  style={styles.noTransactionText}
                >
                  {LL.TransactionScreen.noTransaction()}
                </Text>
              </View>
            )
          }
          sections={sections}
          keyExtractor={keyExtractor}
          onEndReached={fetchNextTransactionsPage}
          onEndReachedThreshold={0.5}
          onRefresh={handleRefresh}
          refreshing={refreshing}
        />
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  skeletonWrapper: { flex: 1, alignSelf: 'stretch', paddingHorizontal: 20 },
  topBar: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  // React Native's Text has no theme colour: without one it is black on the dark theme.
  noTransactionText: {
    fontFamily: fonts.regular,
    fontSize: 24,
    color: colors.textOnBackground,
  },

  noTransactionView: {
    alignItems: 'center',
    flex: 1,
    marginVertical: 48,
  },

  // Same spinner and spacing as the contact screen's list while it loads.
  activityIndicatorView: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 48,
  },

  sectionHeaderContainer: {
    paddingTop: 20,
  },

  sectionHeaderText: {
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 18,
    marginBottom: groupTitleGap,
  },
}));

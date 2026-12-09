import { HideAmountContextProvider } from '@app/graphql/hide-amount-context';
import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Linking } from 'react-native';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockThemedText(),
);
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockSafeAreaInsets(),
);
jest.mock('@app/components/screen', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockScreen(),
);
jest.mock('@app/components/atomic/blink-icon-button', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockBlinkIconButton(),
);
jest.mock('@app/hooks/use-display-currency', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockDisplayCurrency(),
);
jest.mock('@react-navigation/native', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockNavigation(),
);

const mockCopyToClipboard = jest.fn();
jest.mock('@app/hooks', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockAppHooks({ getCopyToClipboard: () => mockCopyToClipboard }),
);

const mockRefetch = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  TransactionFragmentDoc: {},
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
  useTransactionListForDefaultAccountLazyQuery: () => [mockRefetch],
  useHomeAuthedQuery: () => ({ data: undefined }),
}));

jest.mock('@app/components/icon-transactions', () => ({ IconTransaction: () => null }));
jest.mock('@app/components/wallet-summary', () => ({ WalletSummary: () => null }));
jest.mock('@app/components/transaction-date', () => ({ TransactionDate: () => null }));
jest.mock('@app/components/atomic/blink-info', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    BlinkInfo: ({ children }: { children: React.ReactNode }) => (
      <Text testID="blink-info">{children}</Text>
    ),
  };
});
jest.mock('@app/components/hidden-balance-placeholder/hidden-balance-placeholder', () => {
  const { Text } = jest.requireActual('react-native');
  return { HiddenBalancePlaceholder: () => <Text>hidden-balance</Text> };
});

let mockDescription: string | undefined = 'some description';
jest.mock('@app/components/transaction-item', () => ({
  useDescriptionDisplay: () => mockDescription,
}));

jest.mock('@app/hooks/use-resolve-transaction-account', () => ({
  useResolveTransactionAccount: () => ({ status: 'resolved', retry: jest.fn() }),
}));

const mockUseFragment = jest.fn();
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useFragment: () => mockUseFragment(),
}));

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: false, wallets: [] }),
}));

const mockNoTransactions: unknown[] = [];
jest.mock('@app/self-custodial/hooks/use-self-custodial-transaction-fragments', () => ({
  useSelfCustodialTransactionFragments: () => mockNoTransactions,
}));
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ allTransactions: mockNoTransactions }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        date: () => 'Date',
        fees: () => 'Fees',
        description: () => 'Description',
        type: () => 'Type',
        preimageProofOfPayment: () => 'Preimage',
        paymentRequest: () => 'Payment request',
        hasBeenCopiedToClipboard: ({ type }: { type: string }) => `${type} copied`,
        close: () => 'Close',
      },
      TransactionDetailScreen: {
        received: () => 'You received',
        sending: () => 'Sending',
        spent: () => 'You spent',
        paid: () => 'Paid to/from',
        receivingAccount: () => 'Receiving Balance',
        sendingAccount: () => 'Sending Balance',
        txNotBroadcast: ({ countdown }: { countdown: string }) => `Queued, mempool ${countdown}`,
        momentarily: () => 'momentarily',
        copy: ({ entry }: { entry: string }) => `Copy ${entry}`,
        openInBrowser: ({ entry }: { entry: string }) => `Open ${entry} in browser`,
      },
    },
    locale: 'en',
  }),
}));

const TX_ID = 'tx-1';
const NOW_MS = 1_721_800_000_000;

const baseTx = {
  __typename: 'Transaction',
  id: TX_ID,
  status: 'SUCCESS',
  direction: 'SEND',
  createdAt: 1721800000,
  settlementCurrency: 'BTC',
  settlementAmount: -1000,
  settlementFee: 10,
  settlementDisplayFee: '0.01',
  settlementDisplayAmount: '-1.00',
  settlementDisplayCurrency: 'USD',
};

const pendingOnChainTx = (arrivalInMempoolEstimatedAt: number | null) => ({
  ...baseTx,
  settlementVia: {
    __typename: 'SettlementViaOnChain',
    transactionHash: null,
    arrivalInMempoolEstimatedAt,
  },
  initiationVia: { __typename: 'InitiationViaOnChain', address: '' },
});

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: TX_ID },
} as never;

/** One act per second, so the timer state settles and the interval is rebuilt between ticks. */
const tick = async (seconds: number) => {
  for (let i = 0; i < seconds; i += 1) {
    await act(() => {
      jest.advanceTimersByTime(1000);
    });
  }
};

const renderWithTx = async (
  tx: Record<string, unknown>,
  hideAmount = { hideAmount: false, toggleHideAmount: jest.fn() },
) => {
  mockUseFragment.mockReturnValue({ data: tx });
  return render(
    <HideAmountContextProvider value={hideAmount}>
      <TransactionDetailScreen route={route} />
    </HideAmountContextProvider>,
  );
};

describe('TransactionDetailScreen behaviour', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDescription = 'some description';
  });

  describe('onchain transaction not yet broadcast', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: NOW_MS });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('shows the sending heading and a relative countdown to the mempool', async () => {
      const { getByText, getByTestId } = await renderWithTx(
        pendingOnChainTx(NOW_MS / 1000 + 5 * 60),
      );

      expect(getByText('Sending')).toBeTruthy();
      expect(getByTestId('blink-info')).toHaveTextContent('Queued, mempool in 5 minutes');
    });

    it('refetches on the first tick, then waits while the estimate is still ahead', async () => {
      await renderWithTx(pendingOnChainTx(NOW_MS / 1000 + 5 * 60));

      await tick(1);
      expect(mockRefetch).toHaveBeenCalledTimes(1);

      await tick(3);
      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });

    it('refetches on every tick once the estimated arrival has passed', async () => {
      const { getByTestId } = await renderWithTx(pendingOnChainTx(NOW_MS / 1000 - 60));

      expect(getByTestId('blink-info')).toHaveTextContent('Queued, mempool momentarily');

      await tick(3);
      expect(mockRefetch).toHaveBeenCalledTimes(3);
    });

    it('refetches on every tick when there is no arrival estimate, with an empty countdown', async () => {
      const { getByTestId } = await renderWithTx(pendingOnChainTx(null));

      expect(getByTestId('blink-info')).toHaveTextContent(/^Queued, mempool$/);

      await tick(2);
      expect(mockRefetch).toHaveBeenCalledTimes(2);
    });

    it('stops polling once the screen unmounts', async () => {
      const { unmount } = await renderWithTx(pendingOnChainTx(null));
      await unmount();

      await tick(5);
      expect(mockRefetch).not.toHaveBeenCalled();
    });
  });

  describe('amount visibility', () => {
    it('shows a placeholder instead of the amount and toggles it on press', async () => {
      const toggleHideAmount = jest.fn();
      const { getByText, queryByText } = await renderWithTx(
        {
          ...baseTx,
          settlementVia: { __typename: 'SettlementViaLn', preImage: null },
          initiationVia: null,
        },
        { hideAmount: true, toggleHideAmount },
      );

      expect(queryByText('$1.00')).toBeNull();
      await fireEvent.press(getByText('hidden-balance'));
      expect(toggleHideAmount).toHaveBeenCalledTimes(1);
    });
  });

  describe('broadcasted onchain transaction without a hash value', () => {
    // transactionHash undefined still counts as broadcast (only null means queued),
    // so the row renders an empty hash and the explorer opens the bare base URL.
    it('renders an empty hash and passes an empty string to explorer and clipboard', async () => {
      const openURLSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      const { getByText, getByTestId, getAllByTestId } = await renderWithTx({
        ...baseTx,
        settlementVia: { __typename: 'SettlementViaOnChain' },
        initiationVia: null,
      });

      expect(getByText('Transaction Hash')).toBeTruthy();
      await fireEvent.press(getByTestId('arrow-square-out'));
      expect(openURLSpy).toHaveBeenCalledWith('https://mempool.space/tx/');

      await fireEvent.press(getAllByTestId('copy-paste')[0]);
      expect(mockCopyToClipboard).toHaveBeenCalledWith({
        content: '',
        message: 'Transaction Hash copied',
      });
      openURLSpy.mockRestore();
    });
  });

  describe('intraledger transaction', () => {
    it('names the counterparty when it has a username', async () => {
      const { getByText } = await renderWithTx({
        ...baseTx,
        settlementVia: {
          __typename: 'SettlementViaIntraLedger',
          counterPartyUsername: 'alice',
          preImage: null,
        },
        initiationVia: null,
      });

      expect(getByText('Paid to/from')).toBeTruthy();
      expect(getByText('alice')).toBeTruthy();
      expect(getByText('IntraLedger')).toBeTruthy();
    });

    it('falls back to the bank name when the counterparty has no username', async () => {
      const { getByText } = await renderWithTx({
        ...baseTx,
        settlementVia: {
          __typename: 'SettlementViaIntraLedger',
          counterPartyUsername: null,
          preImage: 'intra-preimage',
        },
        initiationVia: null,
      });

      expect(getByText('Blink')).toBeTruthy();
      expect(getByText('intra-preimage')).toBeTruthy();
    });
  });

  describe('rows that depend on optional fields', () => {
    it('copies an empty description when the description is missing', async () => {
      mockDescription = undefined;
      const { getAllByTestId } = await renderWithTx({
        ...baseTx,
        settlementVia: { __typename: 'SettlementViaLn', preImage: null },
        initiationVia: {
          __typename: 'InitiationViaLn',
          paymentHash: '',
          paymentRequest: '',
        },
      });

      // rows in render order: description, Blink internal id
      const copyIcons = getAllByTestId('copy-paste');
      expect(copyIcons).toHaveLength(2);
      await fireEvent.press(copyIcons[0]);
      expect(mockCopyToClipboard).toHaveBeenCalledWith({
        content: '',
        message: 'Description copied',
      });
    });

    it('shows the fee in display currency only when it matches the settlement currency', async () => {
      const { getByText, getAllByText, queryByText } = await renderWithTx({
        ...baseTx,
        settlementDisplayCurrency: 'BTC',
        settlementVia: { __typename: 'SettlementViaLn', preImage: null },
        initiationVia: null,
      });

      // amount and fee both read "$1.00"; no "(1,000 sats)" suffix on the fee
      expect(getByText('Fees')).toBeTruthy();
      expect(getAllByText('$1.00')).toHaveLength(2);
      expect(queryByText('$1.00 (1,000 sats)')).toBeNull();
    });

    it('hides the internal id row when the transaction has no id', async () => {
      const { queryByText } = await renderWithTx({
        ...baseTx,
        id: '',
        settlementVia: { __typename: 'SettlementViaLn', preImage: null },
        initiationVia: null,
      });

      expect(queryByText('Blink Internal Id')).toBeNull();
    });

    it('labels an unknown settlement type as Unknown', async () => {
      const { getByText } = await renderWithTx({
        ...baseTx,
        settlementVia: { __typename: 'SettlementViaSomethingNew' },
        initiationVia: null,
      });

      expect(getByText('Unknown')).toBeTruthy();
    });
  });
});

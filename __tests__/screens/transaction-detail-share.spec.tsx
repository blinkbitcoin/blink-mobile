import { fireEvent, render } from '@testing-library/react-native';

import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockThemedText(),
);
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockSafeAreaInsets(),
);
jest.mock('@app/components/screen', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockScreen(),
);
jest.mock('@app/components/atomic/blink-icon-button', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockBlinkIconButton(),
);
jest.mock('@app/components/atomic/blink-primary-button', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockBlinkPrimaryButton(),
);
jest.mock('@app/graphql/generated', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockGeneratedGraphql(),
);
jest.mock('@app/hooks/use-transaction-note-to-self', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockTransactionNoteToSelf(),
);
jest.mock('@app/hooks/use-display-currency', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockDisplayCurrency(),
);
jest.mock('@react-navigation/native', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockNavigation(),
);
jest.mock('@app/hooks', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockAppHooks({
    getCopyToClipboard: () => jest.fn(),
  }),
);
jest.mock('@app/i18n/i18n-react', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockI18n({
    'common.share': 'share',
    'TransactionDetailScreen.stillPending': 'still-pending',
    'TransactionDetailScreen.failedToSettle': 'failed-to-settle',
  }),
);

jest.mock('@app/components/transaction-date', () => ({
  TransactionDate: () => null,
}));
jest.mock('@app/components/atomic/blink-info', () => ({ BlinkInfo: () => null }));
jest.mock('@app/hooks/use-resolve-transaction-account', () => ({
  useResolveTransactionAccount: () => ({ status: 'resolved', retry: jest.fn() }),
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

const mockCaptureAndShare = jest.fn();
jest.mock('@app/hooks/use-screenshot', () => ({
  useScreenshot: () => ({
    isTakingScreenshot: false,
    captureAndShare: mockCaptureAndShare,
  }),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (args: unknown) => mockToastShow(args),
}));

const mockUseFragment = jest.fn();
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useFragment: () => mockUseFragment(),
}));

const txWith = (status: string, settlementVia: Record<string, unknown>, direction = 'SEND') => ({
  data: {
    __typename: 'Transaction',
    id: 'tx-1',
    status,
    direction,
    createdAt: 1721800000,
    settlementCurrency: 'BTC',
    settlementAmount: -1000,
    settlementFee: 10,
    settlementDisplayFee: '0.01',
    settlementDisplayAmount: '-1.00',
    settlementDisplayCurrency: 'USD',
    memo: null,
    settlementVia,
    initiationVia: { __typename: 'InitiationViaLn', paymentHash: '', paymentRequest: '' },
  },
});

const lightning = { __typename: 'SettlementViaLn', preImage: null };
const queuedOnChain = {
  __typename: 'SettlementViaOnChain',
  transactionHash: null,
  arrivalInMempoolEstimatedAt: null,
};
const unconfirmedOnChain = {
  __typename: 'SettlementViaOnChain',
  transactionHash: '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b',
  arrivalInMempoolEstimatedAt: null,
};

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: 'tx-1' },
} as never;

const renderWith = async (tx: unknown) => {
  mockUseFragment.mockReturnValue(tx);
  return render(<TransactionDetailScreen route={route} />);
};

// Only a settled payment has a receipt. Until then Share is greyed out, and a tap says
// why instead of sharing a receipt that reads as paid: still pending, or failed.
describe('TransactionDetailScreen Share', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    mockCaptureAndShare.mockClear();
    mockToastShow.mockClear();
  });

  afterEach(async () => {
    jest.useRealTimers();
  });

  it('shares the receipt of a settled payment', async () => {
    const { getByTestId } = await renderWith(txWith('SUCCESS', lightning));

    expect(getByTestId('primary-button').props.accessibilityState?.disabled).toBeFalsy();
    // The wrapper has no onPress while Share works: a screen reader must reach the button
    expect(getByTestId('transaction-detail-share').props.accessible).toBe(false);
    await fireEvent.press(getByTestId('primary-button'));

    expect(mockCaptureAndShare).toHaveBeenCalledTimes(1);
    expect(mockToastShow).not.toHaveBeenCalled();
  });

  const unsettled: [string, ReturnType<typeof txWith>, string][] = [
    ['a pending Lightning send', txWith('PENDING', lightning), 'still-pending'],
    ['a queued on-chain send', txWith('PENDING', queuedOnChain), 'still-pending'],
    [
      'an unconfirmed on-chain receive',
      txWith('PENDING', unconfirmedOnChain, 'RECEIVE'),
      'still-pending',
    ],
    ['a failed send', txWith('FAILURE', lightning), 'failed-to-settle'],
  ];

  const translations = {
    TransactionDetailScreen: {
      stillPending: () => 'still-pending',
      failedToSettle: () => 'failed-to-settle',
    },
  };

  unsettled.forEach(([name, tx, reason]) => {
    it(`greys Share out on ${name} and says ${reason}`, async () => {
      const { getByTestId } = await renderWith(tx);

      const share = getByTestId('transaction-detail-share');
      expect(share.props.accessible).toBe(true);
      expect(share.props.accessibilityState).toEqual({ disabled: true });
      expect(share.props.accessibilityHint).toBe(reason);
      await fireEvent.press(getByTestId('primary-button'));

      expect(mockCaptureAndShare).not.toHaveBeenCalled();
      expect(mockToastShow).toHaveBeenCalledTimes(1);
      const [{ message, type }] = mockToastShow.mock.calls[0];
      expect(type).toBe('warning');
      expect(message(translations)).toBe(reason);
    });
  });
});

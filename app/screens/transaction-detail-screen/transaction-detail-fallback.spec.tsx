import type { ResolveTransactionAccountStatus } from '@app/hooks/use-resolve-transaction-account';
import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';
import { fireEvent, render } from '@testing-library/react-native';
import type { JsonElement } from 'test-renderer';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockThemedText(),
);
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockSafeAreaInsets(),
);
jest.mock('@app/components/screen', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockScreen(),
);

jest.mock('@app/components/icon-transactions', () => ({
  IconTransaction: () => null,
}));

jest.mock('@app/components/transaction-date', () => ({
  TransactionDate: () => null,
}));

jest.mock('@app/components/atomic/blink-info', () => ({
  BlinkInfo: () => null,
}));

jest.mock('@app/components/atomic/blink-icon-button', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockBlinkIconButton(),
);
jest.mock('@app/components/atomic/blink-primary-button', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockBlinkPrimaryButton(),
);

const mockUseFragment = jest.fn();
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useFragment: () => mockUseFragment(),
}));

jest.mock('@app/graphql/generated', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockGeneratedGraphql(),
);
jest.mock('@app/hooks', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockAppHooks(),
);
jest.mock('@app/hooks/use-transaction-note-to-self', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockTransactionNoteToSelf(),
);
jest.mock('@app/hooks/use-display-currency', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockDisplayCurrency(),
);

const mockNoFragments: unknown[] = [];
jest.mock('@app/self-custodial/hooks/use-self-custodial-transaction-fragments', () => ({
  useSelfCustodialTransactionFragments: () => mockNoFragments,
}));

const mockSelfCustodialWallet: { allTransactions: unknown[] } = { allTransactions: [] };
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockSelfCustodialWallet,
}));

let mockActiveWallet: { isSelfCustodial: boolean; wallets: unknown[] } = {
  isSelfCustodial: false,
  wallets: [],
};
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockActiveWallet,
}));

const mockGoBack = jest.fn();
const mockPopToTop = jest.fn();
jest.mock('@react-navigation/native', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockNavigation({ getGoBack: () => mockGoBack, getPopToTop: () => mockPopToTop }),
);

jest.mock('@app/i18n/i18n-react', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockI18n({
    'common.tryAgain': 'try-again',
    'common.back': 'back',
    'TransactionDetailScreen.findingAccount': 'finding-account',
    'TransactionDetailScreen.txNotFoundInAccounts': 'tx-not-found',
    'TransactionDetailScreen.txLoadFailed': 'tx-load-failed',
  }),
);

const mockRetry = jest.fn();
let mockResolveStatus: ResolveTransactionAccountStatus = 'resolving';
const mockUseResolveTransactionAccount = jest.fn((_args: unknown) => ({
  status: mockResolveStatus,
  retry: mockRetry,
}));
jest.mock('@app/hooks/use-resolve-transaction-account', () => ({
  useResolveTransactionAccount: (args: unknown) => mockUseResolveTransactionAccount(args),
}));

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: 'tx-1', recipientUserId: 'user-b' },
} as never;

/** Test IDs and text in tree order, which is the order screen readers move through. */
const readingOrder = (node: JsonElement | string): string[] =>
  typeof node === 'string'
    ? [node]
    : [...(node.props.testID ? [node.props.testID] : []), ...node.children.flatMap(readingOrder)];

const renderWithStatus = async (status: ResolveTransactionAccountStatus) => {
  mockResolveStatus = status;
  mockUseFragment.mockReturnValue({ data: {} });
  return render(<TransactionDetailScreen route={route} />);
};

// Fallback UI while the multi-account resolver (#3826) figures out which saved
// profile owns a transaction that is missing from the active account's cache.
describe('TransactionDetailScreen resolver fallback', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockActiveWallet = { isSelfCustodial: false, wallets: [] };
    mockSelfCustodialWallet.allTransactions = [];
  });

  it('offers a back arrow next to close while the transaction is looked up', async () => {
    mockGoBack.mockClear();
    const { getByTestId } = await renderWithStatus('resolving');

    const back = getByTestId('transaction-detail-back');
    expect(back.props.accessibilityLabel).toBe('back');
    await fireEvent.press(back);

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('puts Back and Close before the lookup message for screen readers', async () => {
    const { toJSON } = await renderWithStatus('resolving');

    const order = readingOrder(toJSON() as JsonElement);

    expect(order.indexOf('transaction-detail-back')).toBeGreaterThan(-1);
    expect(order.indexOf('close')).toBeLessThan(order.indexOf('finding-account'));
    expect(order.indexOf('transaction-detail-back')).toBeLessThan(order.indexOf('close'));
  });

  it('closes to Home while the transaction is looked up', async () => {
    mockPopToTop.mockClear();
    const { getByTestId } = await renderWithStatus('resolving');

    await fireEvent.press(getByTestId('close'));

    expect(mockPopToTop).toHaveBeenCalledTimes(1);
  });

  it('passes txid, cache state and the payload hint to the resolver', async () => {
    await renderWithStatus('resolving');

    expect(mockUseResolveTransactionAccount).toHaveBeenCalledWith({
      txid: 'tx-1',
      hasTx: false,
      recipientUserId: 'user-b',
    });
  });

  it('shows the finding-account state while resolving', async () => {
    const { getByText, queryByText } = await renderWithStatus('resolving');

    expect(getByText('finding-account')).toBeTruthy();
    expect(queryByText('tx-not-found')).toBeNull();
  });

  it('shows the finding-account state while switching accounts', async () => {
    const { getByText } = await renderWithStatus('switching');

    expect(getByText('finding-account')).toBeTruthy();
  });

  it('shows the not-found message when no account owns the tx', async () => {
    const { getByText, queryByText } = await renderWithStatus('notFound');

    expect(getByText('tx-not-found')).toBeTruthy();
    expect(queryByText('try-again')).toBeNull();
  });

  it('shows the failure message with a working retry when probing failed', async () => {
    const { getByText, getByTestId } = await renderWithStatus('probeFailed');

    expect(getByText('tx-load-failed')).toBeTruthy();

    await fireEvent.press(getByTestId('primary-button'));
    expect(mockRetry).toHaveBeenCalledTimes(1);
  });

  it('falls back to the failure message when resolved but the fragment stayed empty', async () => {
    const { getByText } = await renderWithStatus('resolved');

    expect(getByText('tx-load-failed')).toBeTruthy();
  });

  it('reports hasTx when the active self-custodial wallet holds the tx in memory', async () => {
    // hasTx keeps the resolver settled on "resolved"; with the fragment still
    // empty the screen must show the actionable failure state, not a spinner.
    mockResolveStatus = 'resolved';
    mockActiveWallet = { isSelfCustodial: true, wallets: [] };
    mockSelfCustodialWallet.allTransactions = [{ id: 'tx-1', paymentType: 'spark' }];
    mockUseFragment.mockReturnValue({ data: {} });
    const { getByText, queryByText } = await render(<TransactionDetailScreen route={route} />);

    expect(mockUseResolveTransactionAccount).toHaveBeenCalledWith(
      expect.objectContaining({ hasTx: true }),
    );
    expect(getByText('tx-load-failed')).toBeTruthy();
    expect(queryByText('finding-account')).toBeNull();
  });

  it('reports hasTx to the resolver when the fragment is populated', async () => {
    mockResolveStatus = 'idle';
    mockUseFragment.mockReturnValue({
      data: { __typename: 'Transaction', id: 'tx-1' },
    });
    await render(<TransactionDetailScreen route={route} />);

    expect(mockUseResolveTransactionAccount).toHaveBeenCalledWith(
      expect.objectContaining({ hasTx: true }),
    );
  });
});

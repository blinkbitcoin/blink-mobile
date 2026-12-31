import { render } from '@testing-library/react-native';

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
  jest.requireActual('../helpers/transaction-detail-mocks').mockAppHooks(),
);
jest.mock('@app/i18n/i18n-react', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockI18n(),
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

// Draws the receipt so its props can be read next to the screen's rows
jest.mock('@app/hooks/use-screenshot', () => ({
  useScreenshot: () => ({ isTakingScreenshot: true, captureAndShare: jest.fn() }),
}));
const mockReceiptProps = jest.fn();
jest.mock('@app/screens/transaction-detail-screen/transaction-receipt', () => {
  const ReactActual = jest.requireActual('react');
  const TransactionReceipt = ReactActual.forwardRef((props: unknown, _ref: unknown) => {
    mockReceiptProps(props);
    return null;
  });
  return { TransactionReceipt };
});

const mockUseFragment = jest.fn();
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useFragment: () => mockUseFragment(),
}));

const MEMO = 'December rent';

const txWith = (settlementVia: Record<string, unknown>, memo: string | null) => ({
  data: {
    __typename: 'Transaction',
    id: 'tx-1',
    status: 'SUCCESS',
    direction: 'SEND',
    createdAt: 1721800000,
    settlementCurrency: 'BTC',
    settlementAmount: -1000,
    settlementFee: 10,
    settlementDisplayFee: '0.01',
    settlementDisplayAmount: '-1.00',
    settlementDisplayCurrency: 'USD',
    memo,
    settlementVia,
    initiationVia: { __typename: 'InitiationViaOnChain', address: '' },
  },
});

const onChain = {
  __typename: 'SettlementViaOnChain',
  transactionHash: '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b',
  arrivalInMempoolEstimatedAt: null,
};
const lightning = { __typename: 'SettlementViaLn', preImage: null };

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: 'tx-1' },
} as never;

const renderWith = async (tx: unknown) => {
  mockReceiptProps.mockClear();
  mockUseFragment.mockReturnValue(tx);
  return render(<TransactionDetailScreen route={route} />);
};

const receiptMessage = () => mockReceiptProps.mock.calls.at(-1)?.[0].message;

// Product ruling: an on-chain payment shows no message, even one the custodial send flow
// sent as its memo. The screen and the shared receipt agree, so the image never says
// something the screen didn't (blink-wip#2774 moves that field to a note to self).
describe('TransactionDetailScreen on-chain message', () => {
  it('has no message row and no receipt note for an on-chain payment without a memo', async () => {
    const { queryByTestId } = await renderWith(txWith(onChain, null));

    expect(queryByTestId('message')).toBeNull();
    expect(receiptMessage()).toBeUndefined();
  });

  it('leaves a memo typed in the send flow off both the screen and the receipt', async () => {
    const { queryByTestId, queryByText } = await renderWith(txWith(onChain, MEMO));

    expect(queryByTestId('message')).toBeNull();
    expect(queryByText(MEMO)).toBeNull();
    expect(receiptMessage()).toBeUndefined();
  });

  it('shows the same message on the screen and the receipt off chain', async () => {
    const { getByTestId, getByText } = await renderWith(txWith(lightning, MEMO));

    expect(getByTestId('message')).toBeTruthy();
    expect(getByText(MEMO)).toBeTruthy();
    expect(receiptMessage()).toBe(MEMO);
  });
});

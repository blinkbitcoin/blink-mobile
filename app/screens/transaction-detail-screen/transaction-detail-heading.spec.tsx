import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';

import { render } from '@testing-library/react-native';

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
jest.mock('@app/components/atomic/blink-primary-button', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockBlinkPrimaryButton(),
);
jest.mock('@app/graphql/generated', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockGeneratedGraphql(),
);
jest.mock('@app/hooks', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockAppHooks(),
);
jest.mock('@app/hooks/use-display-currency', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockDisplayCurrency(),
);
jest.mock('@react-navigation/native', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockNavigation(),
);

/** The screen reads the wallet history to tell whether the transaction being shown is the
 *  newest one. Mocked away here because this spec only renders the heading, and loading
 *  the real mapper would pull the generated enums that the graphql mock above leaves out. */
const mockNoFragments: unknown[] = [];
jest.mock('@app/self-custodial/hooks/use-self-custodial-transaction-fragments', () => ({
  useSelfCustodialTransactionFragments: () => mockNoFragments,
}));

const mockNoTransactions: unknown[] = [];
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ allTransactions: mockNoTransactions }),
}));

jest.mock('@app/components/icon-transactions', () => ({ IconTransaction: () => null }));
jest.mock('@app/components/wallet-summary', () => ({ WalletSummary: () => null }));
jest.mock('@app/components/transaction-date', () => ({ TransactionDate: () => null }));
jest.mock('@app/components/atomic/blink-info', () => ({ BlinkInfo: () => null }));
jest.mock('@app/components/transaction-item', () => ({
  useDescriptionDisplay: () => 'some description',
}));
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: false, wallets: [] }),
}));
jest.mock('@app/hooks/use-resolve-transaction-account', () => ({
  useResolveTransactionAccount: () => ({ status: 'resolved', retry: jest.fn() }),
}));

const mockUseFragment = jest.fn();
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useFragment: () => mockUseFragment(),
}));

// Real english copy, so the assertions below pin the whole heading and not a stub.
jest.mock('@app/i18n/i18n-react', () => {
  const { i18nObject } = jest.requireActual('@app/i18n/i18n-util');
  const { loadLocale } = jest.requireActual('@app/i18n/i18n-util.sync');
  loadLocale('en');
  return { useI18nContext: () => ({ LL: i18nObject('en'), locale: 'en' }) };
});

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: 'tx-1' },
} as never;

const lightningSend = {
  __typename: 'Transaction',
  id: 'tx-1',
  status: 'SUCCESS',
  direction: 'SEND',
  memo: 'Pay to catalyst@blink.sv',
  createdAt: 1785589616,
  settlementAmount: -23,
  settlementFee: 2,
  settlementDisplayAmount: '-0.01',
  settlementDisplayFee: '0.00',
  settlementCurrency: 'BTC',
  settlementDisplayCurrency: 'USD',
  settlementVia: { __typename: 'SettlementViaLn', preImage: null },
  initiationVia: { __typename: 'InitiationViaLn', paymentHash: 'c94e998a' },
};

// transactionHash === null is what marks an onchain send as still queued.
const queuedOnChainSend = {
  ...lightningSend,
  settlementVia: {
    __typename: 'SettlementViaOnChain',
    transactionHash: null,
    arrivalInMempoolEstimatedAt: null,
  },
  initiationVia: { __typename: 'InitiationViaOnChain', address: 'bc1qexample' },
};

const renderHeading = async (tx: unknown) => {
  mockUseFragment.mockReturnValue({ data: tx });
  const tree = await render(<TransactionDetailScreen route={route} />);
  const heading = tree.container
    .queryAll((node) => node.type === 'Text')
    .find((node) => node.props.type === 'h2');

  return { heading, tree };
};

// The heading lost its trailing word intermittently on Android: the Text was
// measured as one line, then re-broken after "You" on a later layout pass, and
// the wrapped word fell outside the already-fixed container height. Pinning it
// to a single line makes that unrepresentable; adjustsFontSizeToFit keeps a
// long locale whole under font scaling rather than trading the drop for an
// ellipsis.
describe('TransactionDetailScreen heading', () => {
  beforeEach(() => jest.clearAllMocks());

  const cases: { name: string; tx: unknown; copy: string }[] = [
    { name: 'spend', tx: lightningSend, copy: 'You spent' },
    {
      name: 'receive',
      tx: { ...lightningSend, direction: 'RECEIVE', settlementAmount: 23 },
      copy: 'You received',
    },
    { name: 'queued onchain send', tx: queuedOnChainSend, copy: 'Sending' },
  ];

  cases.forEach(({ name, tx, copy }) => {
    it(`renders the full ${name} copy, never a truncated prefix`, async () => {
      const { heading, tree } = await renderHeading(tx);

      expect(heading?.props.children).toBe(copy);
      await tree.unmount();
    });

    it(`keeps the ${name} heading on one line, shrinking rather than clipping`, async () => {
      const { heading, tree } = await renderHeading(tx);

      expect(heading?.props.numberOfLines).toBe(1);
      expect(heading?.props.adjustsFontSizeToFit).toBe(true);
      await tree.unmount();
    });
  });
});

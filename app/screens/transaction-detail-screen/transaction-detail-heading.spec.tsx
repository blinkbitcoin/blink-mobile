import { WalletCurrency } from '@app/graphql/generated';
import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';
import { toTransactionFragment } from '@app/self-custodial/mappers/to-transaction-fragment';
import {
  type NormalizedTransaction,
  PaymentType,
  TransactionDirection,
  TransactionStatus,
} from '@app/types/transaction';
import { AccountType } from '@app/types/wallet';
import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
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
jest.mock('@app/components/atomic/blink-icon-button', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockBlinkIconButton(),
);
jest.mock('@app/components/atomic/blink-primary-button', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockBlinkPrimaryButton(),
);
// The enums are real so the self-custodial cases can go through the real mapper.
jest.mock('@app/graphql/generated', () => {
  const { TxDirection, TxStatus } = jest.requireActual('@app/graphql/generated');
  return {
    ...jest
      .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
      .mockGeneratedGraphql(),
    TxDirection,
    TxStatus,
  };
});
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
const mockGoBack = jest.fn();
const mockPopToTop = jest.fn();
jest.mock('@react-navigation/native', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockNavigation({ getGoBack: () => mockGoBack, getPopToTop: () => mockPopToTop }),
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
jest.mock('@app/components/transaction-date', () => ({ TransactionDate: () => null }));
jest.mock('@app/components/atomic/blink-info', () => ({ BlinkInfo: () => null }));
let mockIsSelfCustodial = false;
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: mockIsSelfCustodial, wallets: [] }),
}));
jest.mock('@app/hooks/use-resolve-transaction-account', () => ({
  useResolveTransactionAccount: () => ({ status: 'resolved', retry: jest.fn() }),
}));

let mockHideAmount = false;
jest.mock('@app/graphql/hide-amount-context', () => ({
  useHideAmount: () => ({ hideAmount: mockHideAmount, toggleHideAmount: jest.fn() }),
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

// Once the transaction hash is known the same onchain send has left the queue.
const broadcastOnChainSend = {
  ...queuedOnChainSend,
  settlementVia: {
    ...queuedOnChainSend.settlementVia,
    transactionHash: '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b',
  },
};

// A transfer to yourself pays no one, which is why the heading says "sent" and not "spent".
// It documents that motivation rather than adding coverage: the heading never reads the
// settlement rail, so this passes for the same reason the lightning send does.
const selfTransfer = {
  ...lightningSend,
  memo: null,
  settlementVia: { __typename: 'SettlementViaIntraLedger', counterPartyUsername: null },
  initiationVia: { __typename: 'InitiationViaIntraLedger', counterPartyUsername: null },
};

const selfCustodialSend = (overrides: Partial<NormalizedTransaction>): NormalizedTransaction => ({
  id: 'tx-1',
  amount: { amount: 23, currency: WalletCurrency.Btc, currencyCode: WalletCurrency.Btc },
  direction: TransactionDirection.Send,
  status: TransactionStatus.Completed,
  timestamp: 1785589616,
  paymentType: PaymentType.Spark,
  sourceAccountType: AccountType.SelfCustodial,
  ...overrides,
});

/** Test IDs and text in tree order, which is the order screen readers move through. */
const readingOrder = (node: JsonElement | string): string[] =>
  typeof node === 'string'
    ? [node]
    : [...(node.props.testID ? [node.props.testID] : []), ...node.children.flatMap(readingOrder)];

const renderHeading = async (tx: unknown) => {
  mockUseFragment.mockReturnValue({ data: tx });
  const tree = await render(<TransactionDetailScreen route={route} />);
  const heading = tree.getByTestId('transaction-heading');

  return { heading, tree };
};

// The heading lost its trailing word intermittently on Android: the Text was
// measured as one line, then re-broken after "You" on a later layout pass, and
// the wrapped word fell outside the already-fixed container height. Pinning it
// to a single line makes that unrepresentable; adjustsFontSizeToFit keeps a
// long locale whole under font scaling rather than trading the drop for an
// ellipsis.
describe('TransactionDetailScreen heading', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockIsSelfCustodial = false;
  });

  const cases: { name: string; tx: unknown; copy: string }[] = [
    { name: 'send', tx: lightningSend, copy: 'You sent' },
    { name: 'self-transfer', tx: selfTransfer, copy: 'You sent' },
    {
      name: 'receive',
      tx: { ...lightningSend, direction: 'RECEIVE', settlementAmount: 23 },
      copy: 'You received',
    },
    { name: 'queued onchain send', tx: queuedOnChainSend, copy: 'Sending' },
    { name: 'broadcast onchain send', tx: broadcastOnChainSend, copy: 'You sent' },
    // Today's behaviour, not a decision: the heading ignores status, so a payment that
    // failed or has not settled still reads "You sent". The follow-up that makes the
    // heading status-aware flips these on purpose.
    {
      name: 'failed send',
      tx: { ...lightningSend, status: 'FAILURE' },
      copy: 'You sent',
    },
    {
      name: 'pending send',
      tx: { ...lightningSend, status: 'PENDING' },
      copy: 'You sent',
    },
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

  // Custodial notes aren't saved until the backend stores them, so the field stays off
  // rather than drop what is typed in it
  it('leaves out the note-to-self field', async () => {
    const { tree } = await renderHeading(lightningSend);

    expect(tree.queryByPlaceholderText('Add note to self')).toBeNull();
    await tree.unmount();
  });
});

// The display currency mock formats every amount unsigned, as the screen asks it to.
describe('TransactionDetailScreen hero amounts', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockIsSelfCustodial = false;
    mockHideAmount = false;
  });

  // Hidden amounts stay laid out under the placeholder, so the hero keeps its height and
  // nothing below it moves; screen readers skip them on both platforms.
  it('keeps hidden amounts laid out but invisible, with the placeholder over them', async () => {
    mockHideAmount = true;
    const { tree } = await renderHeading(lightningSend);

    // Hidden from the accessibility tree, so only a lookup that includes hidden elements
    // finds them
    expect(tree.queryByText('-$1.00')).toBeNull();
    const hidden = { includeHiddenElements: true };
    const amounts = tree.getByTestId('transaction-detail-amounts', hidden);
    expect(StyleSheet.flatten(amounts.props.style).opacity).toBe(0);
    expect(amounts.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(amounts.props.accessibilityElementsHidden).toBe(true);
    expect(tree.getByText('-$1.00', hidden)).toBeTruthy();
    expect(tree.getByTestId('hidden-balance-placeholder')).toBeTruthy();
    await tree.unmount();
  });

  it("shows the amounts with no placeholder when they aren't hidden", async () => {
    const { tree } = await renderHeading(lightningSend);

    const amounts = tree.getByTestId('transaction-detail-amounts');
    expect(StyleSheet.flatten(amounts.props.style).opacity).toBeUndefined();
    expect(amounts.props.importantForAccessibility).toBe('auto');
    expect(tree.queryByTestId('hidden-balance-placeholder')).toBeNull();
    await tree.unmount();
  });

  // The amounts are hidden from screen readers while hidden, so the toggle names itself
  it('names the amount toggle by what it shows', async () => {
    mockHideAmount = true;
    const hidden = (await renderHeading(lightningSend)).tree;
    const toggle = hidden.getByRole('button', { name: 'Balance hidden' });
    expect(toggle.props.accessibilityHint).toBe('Shows your balance on this screen');
    await hidden.unmount();

    mockHideAmount = false;
    const shown = (await renderHeading(lightningSend)).tree;
    expect(shown.getByRole('button', { name: '-$1.00, -1,000 sats' })).toBeTruthy();
    await shown.unmount();
  });

  it('signs both lines of a send with a minus', async () => {
    const { tree } = await renderHeading(lightningSend);

    expect(tree.getByText('-$1.00')).toBeTruthy();
    expect(tree.getByText('-1,000 sats')).toBeTruthy();
    await tree.unmount();
  });

  it('leaves a receive unsigned', async () => {
    const { tree } = await renderHeading({
      ...lightningSend,
      direction: 'RECEIVE',
      settlementAmount: 23,
    });

    expect(tree.getByText('$1.00')).toBeTruthy();
    expect(tree.getByText('1,000 sats')).toBeTruthy();
    expect(tree.queryByText('-$1.00')).toBeNull();
    await tree.unmount();
  });
});

// Self-custodial transactions reach the screen through the same Apollo fragment, written
// there by `toTransactionFragment`, so these cases render what that mapper produces.
describe('TransactionDetailScreen heading for a self-custodial wallet', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockIsSelfCustodial = true;
  });

  const cases: { name: string; tx: NormalizedTransaction; copy: string }[] = [
    { name: 'spark send', tx: selfCustodialSend({}), copy: 'You sent' },
    {
      name: 'receive',
      tx: selfCustodialSend({ direction: TransactionDirection.Receive }),
      copy: 'You received',
    },
    // The mapper always sets transactionHash, so a self-custodial onchain send never
    // reads "Sending", even while it is still pending.
    {
      name: 'pending onchain send',
      tx: selfCustodialSend({
        paymentType: PaymentType.Onchain,
        status: TransactionStatus.Pending,
      }),
      copy: 'You sent',
    },
  ];

  cases.forEach(({ name, tx, copy }) => {
    it(`renders the full ${name} copy`, async () => {
      const { heading, tree } = await renderHeading(toTransactionFragment(tx));

      expect(heading?.props.children).toBe(copy);
      await tree.unmount();
    });
  });

  it('offers a back arrow next to close that leaves the screen', async () => {
    const { tree } = await renderHeading(toTransactionFragment(selfCustodialSend({})));

    const back = tree.getByTestId('transaction-detail-back');
    expect(back.props.accessibilityLabel).toBe('Back');
    await fireEvent.press(back);

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockPopToTop).not.toHaveBeenCalled();
    await tree.unmount();
  });

  it('puts Back and Close first for screen readers', async () => {
    const { tree } = await renderHeading(toTransactionFragment(selfCustodialSend({})));

    const order = readingOrder(tree.toJSON() as JsonElement);

    expect(order.indexOf('transaction-detail-back')).toBe(order.indexOf('screen') + 1);
    expect(order.indexOf('close')).toBeLessThan(order.indexOf('transaction-heading'));
    await tree.unmount();
  });

  it('closes to Home, not one screen back', async () => {
    const { tree } = await renderHeading(toTransactionFragment(selfCustodialSend({})));

    await fireEvent.press(tree.getByTestId('close'));

    expect(mockPopToTop).toHaveBeenCalledTimes(1);
    expect(mockGoBack).not.toHaveBeenCalled();
    await tree.unmount();
  });

  it('offers the note-to-self field', async () => {
    const { tree } = await renderHeading(toTransactionFragment(selfCustodialSend({})));

    expect(tree.getByPlaceholderText('Add note to self')).toBeTruthy();
    await tree.unmount();
  });

  it('gives the heading the full width, so its box never depends on the text', async () => {
    const { heading, tree } = await renderHeading(lightningSend);

    expect(StyleSheet.flatten(heading?.props.style).alignSelf).toBe('stretch');
    await tree.unmount();
  });
});

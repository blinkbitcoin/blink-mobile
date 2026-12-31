import { fireEvent, render } from '@testing-library/react-native';

import { WalletCurrency } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';
import { toTransactionFragments } from '@app/self-custodial/mappers/to-transaction-fragment';
import { getTransactionDescription } from '@app/self-custodial/mappers/transaction-description';
import {
  PaymentType,
  TransactionDirection,
  TransactionStatus,
  type NormalizedTransaction,
} from '@app/types/transaction';
import { AccountType } from '@app/types/wallet';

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
// The real enums and fragment document, so the real mapper below can run
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useTransactionListForDefaultAccountLazyQuery: () => [jest.fn()],
  useHomeAuthedQuery: () => ({ data: undefined }),
}));
jest.mock('@app/hooks/use-transaction-note-to-self', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockTransactionNoteToSelf(),
);
jest.mock('@app/hooks/use-display-currency', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockDisplayCurrency(),
);
jest.mock('@react-navigation/native', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockNavigation(),
);
const mockCopyToClipboard = jest.fn();
jest.mock('@app/hooks', () =>
  jest
    .requireActual('../helpers/transaction-detail-mocks')
    .mockAppHooks({ getCopyToClipboard: () => mockCopyToClipboard }),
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
  useActiveWallet: () => ({ isSelfCustodial: true, wallets: [] }),
}));

let mockSelfCustodialTransactions: NormalizedTransaction[] = [];
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ allTransactions: mockSelfCustodialTransactions }),
}));
jest.mock('@app/self-custodial/hooks/use-self-custodial-transaction-fragments', () => ({
  useSelfCustodialTransactionFragments: () => [],
}));

// Draws the receipt so its props can be read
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

loadLocale('en');
const LL = i18nObject('en');

const payment = (paymentType: PaymentType, memo: string | undefined): NormalizedTransaction => ({
  id: 'sc-1',
  amount: {
    amount: 1000,
    currency: WalletCurrency.Btc,
    currencyCode: WalletCurrency.Btc,
  },
  direction: TransactionDirection.Receive,
  status: TransactionStatus.Completed,
  timestamp: 1700000000,
  paymentType,
  sourceAccountType: AccountType.SelfCustodial,
  memo,
});

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: 'sc-1' },
} as never;

/** What the screen gets for a self-custodial payment: the fragment the wallet's
 *  hook writes, with the list's description in its memo. */
const renderWith = async (raw: NormalizedTransaction) => {
  mockSelfCustodialTransactions = [raw];
  const [fragment] = toTransactionFragments([raw], undefined, (tx) =>
    getTransactionDescription(tx, LL),
  );
  mockUseFragment.mockReturnValue({ data: fragment });
  return { ...(await render(<TransactionDetailScreen route={route} />)), fragment };
};

const receiptMessage = () => mockReceiptProps.mock.calls.at(-1)?.[0].message;

// A self-custodial fragment's memo is the list's description: "Lightning Payment" or
// "Spark Transfer" when the payer wrote nothing. The Message row and the receipt's
// Note read the payment's own memo instead.
describe('TransactionDetailScreen self-custodial message', () => {
  beforeEach(async () => {
    mockCopyToClipboard.mockClear();
    mockReceiptProps.mockClear();
  });
  [PaymentType.Lightning, PaymentType.Spark].forEach((paymentType) => {
    it(`shows "-" for a ${paymentType} payment without a memo, never the list's label`, async () => {
      const { getByTestId, getByText, queryByText, fragment } = await renderWith(
        payment(paymentType, undefined),
      );

      // The fragment really carries the label, so the screen must not use it
      expect(fragment.memo).toBeTruthy();
      expect(queryByText(fragment.memo as string)).toBeNull();
      expect(getByText('-')).toBeTruthy();
      await fireEvent.press(getByTestId('message'));

      expect(mockCopyToClipboard).not.toHaveBeenCalled();
      expect(receiptMessage()).toBeUndefined();
    });
  });

  it('shows, copies and puts on the receipt a memo the payer wrote', async () => {
    const { getByTestId, getByText } = await renderWith(payment(PaymentType.Lightning, 'Coffee'));

    expect(getByText('Coffee')).toBeTruthy();
    await fireEvent.press(getByTestId('message'));

    expect(mockCopyToClipboard.mock.calls[0][0].content).toBe('Coffee');
    expect(receiptMessage()).toBe('Coffee');
  });

  it("keeps a real memo that reads like the list's label", async () => {
    const label = LL.TransactionDescription.lightningPayment();
    const { getByTestId, getByText } = await renderWith(payment(PaymentType.Lightning, label));

    expect(getByText(label)).toBeTruthy();
    await fireEvent.press(getByTestId('message'));

    expect(mockCopyToClipboard.mock.calls[0][0].content).toBe(label);
    expect(receiptMessage()).toBe(label);
  });
});

import { HideAmountContextProvider } from '@app/graphql/hide-amount-context';
import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';
import { NoteToSelfNotice } from '@app/types/transaction-note-to-self';
import { act, render } from '@testing-library/react-native';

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
jest.mock('@app/hooks/use-display-currency', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockDisplayCurrency(),
);
jest.mock('@app/hooks', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockAppHooks({ getCopyToClipboard: () => jest.fn() }),
);

const mockTurnOnBackup = jest.fn();
const mockDismissNotice = jest.fn();
jest.mock('@app/hooks/use-transaction-note-to-self', () => ({
  useTransactionNoteToSelf: () => ({
    noteToSelf: '',
    setNoteToSelf: () => {},
    save: () => {},
    onFocus: () => {},
    notice: 'on-this-phone',
    dismissNotice: mockDismissNotice,
    turnOnBackup: mockTurnOnBackup,
  }),
}));

type ModalProps = {
  notice: NoteToSelfNotice | null;
  onDismiss: () => void;
  onTurnOnBackup: () => void;
};
let mockModalProps: ModalProps | undefined;
jest.mock('@app/self-custodial/components/transaction-note-to-self-notice-modal', () => ({
  TransactionNoteToSelfNoticeModal: (props: ModalProps) => {
    mockModalProps = props;
    return null;
  },
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn(), popToTop: jest.fn(), navigate: mockNavigate }),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useTransactionListForDefaultAccountLazyQuery: () => [jest.fn()],
  useHomeAuthedQuery: () => ({ data: undefined }),
}));

jest.mock('@app/components/icon-transactions', () => ({ IconTransaction: () => null }));
jest.mock('@app/components/wallet-summary', () => ({ WalletSummary: () => null }));
jest.mock('@app/components/transaction-date', () => ({ TransactionDate: () => null }));
jest.mock('@app/components/atomic/blink-info', () => ({ BlinkInfo: () => null }));
jest.mock('@app/components/hidden-balance-placeholder/hidden-balance-placeholder', () => ({
  HiddenBalancePlaceholder: () => null,
}));
jest.mock('@app/components/transaction-item', () => ({
  useDescriptionDisplay: () => 'some description',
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
  useActiveWallet: () => ({ isSelfCustodial: true, wallets: [] }),
}));
const mockNoTransactions: unknown[] = [];
jest.mock('@app/self-custodial/hooks/use-self-custodial-transaction-fragments', () => ({
  useSelfCustodialTransactionFragments: () => mockNoTransactions,
}));
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ allTransactions: mockNoTransactions }),
}));

jest.mock('@app/i18n/i18n-react', () => {
  jest.requireActual('@app/i18n/i18n-util.sync').loadLocale('en');
  const LL = jest.requireActual('@app/i18n/i18n-util').i18nObject('en');
  return { useI18nContext: () => ({ LL, locale: 'en' }) };
});

const TX_ID = 'tx-1';

const tx = {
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
  settlementVia: { __typename: 'SettlementViaLn', preImage: null },
  initiationVia: { __typename: 'InitiationViaLn', paymentHash: 'h', paymentRequest: 'r' },
};

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: TX_ID },
} as never;

const popup = () => {
  if (!mockModalProps) throw new Error('popup not rendered');
  return mockModalProps;
};

describe('TransactionDetailScreen note to self popup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockModalProps = undefined;
    mockUseFragment.mockReturnValue({ data: tx });
  });

  /** The finished backup comes back to this transaction, so the screen names it. */
  it('records "Turn on backup" and opens the cloud backup screen for this transaction', async () => {
    render(
      <HideAmountContextProvider value={{ hideAmount: false, toggleHideAmount: jest.fn() }}>
        <TransactionDetailScreen route={route} />
      </HideAmountContextProvider>,
    );
    await act(async () => {});

    expect(popup().notice).toBe(NoteToSelfNotice.OnThisPhone);

    await act(async () => popup().onTurnOnBackup());

    expect(mockTurnOnBackup).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialCloudBackup', {
      returnToTransactionId: TX_ID,
    });
  });
});

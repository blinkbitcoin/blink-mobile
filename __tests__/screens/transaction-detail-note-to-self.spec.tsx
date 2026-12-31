import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';
import { it } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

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
const mockSetNoteToSelf = jest.fn();
const mockSaveNoteToSelf = jest.fn();
const mockOnNoteToSelfFocus = jest.fn();
const mockDismissNotice = jest.fn();
const mockTurnOnBackup = jest.fn();
let mockNoteToSelf = '';
let mockNotice: string | null = null;
jest.mock('@app/hooks/use-transaction-note-to-self', () => ({
  useTransactionNoteToSelf: () => ({
    noteToSelf: mockNoteToSelf,
    setNoteToSelf: mockSetNoteToSelf,
    save: mockSaveNoteToSelf,
    onFocus: mockOnNoteToSelfFocus,
    notice: mockNotice,
    dismissNotice: mockDismissNotice,
    turnOnBackup: mockTurnOnBackup,
  }),
}));
const mockNoticeModal = jest.fn();
jest.mock('@app/self-custodial/components/transaction-note-to-self-notice-modal', () => ({
  TransactionNoteToSelfNoticeModal: (props: unknown) => {
    mockNoticeModal(props);
    return null;
  },
}));
jest.mock('@app/hooks/use-display-currency', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockDisplayCurrency(),
);
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: jest.fn(),
    popToTop: jest.fn(),
  }),
}));
jest.mock('@app/hooks', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockAppHooks({
    getCopyToClipboard: () => jest.fn(),
  }),
);
jest.mock('@app/i18n/i18n-react', () =>
  jest.requireActual('../helpers/transaction-detail-mocks').mockI18n({
    'TransactionDetailScreen.addNoteToSelf': 'Add note to self',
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
  useActiveWallet: () => ({ isSelfCustodial: true, wallets: [] }),
}));

const mockNoTransactions: unknown[] = [];
jest.mock('@app/self-custodial/hooks/use-self-custodial-transaction-fragments', () => ({
  useSelfCustodialTransactionFragments: () => mockNoTransactions,
}));
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ allTransactions: mockNoTransactions }),
}));
jest.mock('@app/hooks/use-screenshot', () => ({
  useScreenshot: () => ({ isTakingScreenshot: false, captureAndShare: jest.fn() }),
}));

const mockUseFragment = jest.fn();
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useFragment: () => mockUseFragment(),
}));

const settledLightningSend = {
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
    memo: null,
    settlementVia: { __typename: 'SettlementViaLn', preImage: null },
    initiationVia: { __typename: 'InitiationViaLn', paymentHash: '', paymentRequest: '' },
  },
};

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: 'tx-1' },
} as never;

const renderScreen = async () => {
  mockUseFragment.mockReturnValue(settledLightningSend);
  return render(<TransactionDetailScreen route={route} />);
};

// The screen hands the field's events to useTransactionNoteToSelf, which decides what is
// saved and when (use-transaction-note-to-self.spec.ts).
describe('TransactionDetailScreen note to self field', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockNoteToSelf = '';
    mockNotice = null;
  });

  it('hands typing to the hook without saving on every key', async () => {
    await renderScreen();

    await fireEvent.changeText(screen.getByTestId('add-note'), 'Rent');

    expect(mockSetNoteToSelf).toHaveBeenCalledWith('Rent');
    expect(mockSaveNoteToSelf).not.toHaveBeenCalled();
  });

  it('saves when the field is left', async () => {
    await renderScreen();

    await fireEvent(screen.getByTestId('add-note'), 'blur');

    expect(mockSaveNoteToSelf).toHaveBeenCalledTimes(1);
  });

  it('saves when the clear icon empties the field, which fires no blur', async () => {
    mockNoteToSelf = 'Rent';
    await renderScreen();

    await fireEvent.press(screen.getByTestId('clear-note'));

    expect(mockSetNoteToSelf).toHaveBeenCalledWith('');
    expect(mockSaveNoteToSelf).toHaveBeenCalledTimes(1);
  });

  it('tells the hook when the field is focused, for the on-this-phone popup', async () => {
    await renderScreen();

    await fireEvent(screen.getByTestId('add-note'), 'focus');

    expect(mockOnNoteToSelfFocus).toHaveBeenCalledTimes(1);
  });

  it.each([null, 'on-this-phone', 'backed-up'])(
    'draws the popup the hook asks for (%s)',
    async (notice) => {
      mockNotice = notice;
      await renderScreen();

      expect(mockNoticeModal).toHaveBeenLastCalledWith(
        expect.objectContaining({ notice, onDismiss: mockDismissNotice }),
      );
    },
  );

  /** The finished backup comes back to this transaction, so the screen names it. */
  it('records Turn on backup and opens the cloud backup screen for this transaction', async () => {
    mockNotice = 'on-this-phone';
    await renderScreen();

    await act(() => mockNoticeModal.mock.lastCall[0].onTurnOnBackup());

    expect(mockTurnOnBackup).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialCloudBackup', {
      returnToTransactionId: 'tx-1',
    });
  });
});

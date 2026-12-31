import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';

import { fireEvent, render } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { surfaceColor } from '../../../__tests__/helpers/surface-color';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockThemedText(),
);
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockSafeAreaInsets(),
);
jest.mock('@app/components/screen', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockScreen(),
);
// IconAction renders a BlinkIconButton; the shared mock reduces it to a plain
// Pressable so the explorer / copy icons can be pressed by testID.
jest.mock('@app/components/atomic/blink-icon-button', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockBlinkIconButton(),
);
jest.mock('@app/graphql/generated', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockGeneratedGraphql(),
);
jest.mock('@app/hooks/use-display-currency', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockDisplayCurrency(),
);
jest.mock('@react-navigation/native', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockNavigation(),
);

jest.mock('@app/components/icon-transactions', () => ({
  IconTransaction: () => null,
}));

jest.mock('@app/components/wallet-summary', () => ({
  WalletSummary: () => null,
}));

jest.mock('@app/components/transaction-date', () => ({
  TransactionDate: () => null,
}));

jest.mock('@app/components/atomic/blink-info', () => ({
  BlinkInfo: () => null,
}));

jest.mock('@app/components/transaction-item', () => ({
  useDescriptionDisplay: () => 'some description',
}));

// These specs always render with a populated fragment; the multi-account
// resolver (#3826) is exercised in transaction-detail-fallback.spec.tsx.
jest.mock('@app/hooks/use-resolve-transaction-account', () => ({
  useResolveTransactionAccount: () => ({ status: 'resolved', retry: jest.fn() }),
}));

const mockUseFragment = jest.fn();
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useFragment: () => mockUseFragment(),
}));

const mockCopyToClipboard = jest.fn();
jest.mock('@app/hooks', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockAppHooks({ getCopyToClipboard: () => mockCopyToClipboard }),
);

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

jest.mock('@app/i18n/i18n-react', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockI18n(),
);

const ONCHAIN_TX_HASH = '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b';
const SPARK_TX_ID = '0196fe12-7fca-7d55-8d9d-1af6f9f0e7b9';
const LN_PAYMENT_HASH = '0001020304050607080900010203040506070809000102030405060708090102';
const LN_PRE_IMAGE = '6bb1e9a3bf6bcbe27a0c1f3a4b7a6a3b4b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e';
const LN_PAYMENT_REQUEST = 'lnbc10u1p0example000payment000request000string';
const TX_ID = 'tx-1';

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

const broadcastedOnChainTx = (transactionHash: string) => ({
  data: {
    ...baseTx,
    settlementVia: {
      __typename: 'SettlementViaOnChain',
      transactionHash,
      arrivalInMempoolEstimatedAt: null,
    },
    initiationVia: { __typename: 'InitiationViaOnChain', address: '' },
  },
});

const lightningTx = {
  data: {
    ...baseTx,
    settlementVia: { __typename: 'SettlementViaLn', preImage: LN_PRE_IMAGE },
    initiationVia: {
      __typename: 'InitiationViaLn',
      paymentHash: LN_PAYMENT_HASH,
      paymentRequest: LN_PAYMENT_REQUEST,
    },
  },
};

const route = {
  key: 'transactionDetail',
  name: 'transactionDetail',
  params: { txid: TX_ID },
} as never;

const renderScreenWithTx = async (tx: unknown) => {
  mockUseFragment.mockReturnValue(tx);
  return render(<TransactionDetailScreen route={route} />);
};

const copiedContents = () => mockCopyToClipboard.mock.calls.map(([{ content }]) => content);

// Regression guards for the #3732 / #3898 icon-row rework: every copy /
// open-in-explorer icon on the detail rows must fire its handler with the
// right payload when tapped.
describe('TransactionDetailScreen row icon actions', () => {
  const openURLSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

  beforeEach(() => {
    openURLSpy.mockClear();
    mockCopyToClipboard.mockClear();
  });

  describe('broadcasted onchain transaction', () => {
    it('opens the hex transaction hash on the block explorer', async () => {
      const { getByTestId } = await renderScreenWithTx(broadcastedOnChainTx(ONCHAIN_TX_HASH));

      await fireEvent.press(getByTestId('arrow-square-out'));

      expect(openURLSpy).toHaveBeenCalledWith(`https://mempool.space/tx/${ONCHAIN_TX_HASH}`);
    });

    it('opens a spark transaction (UUID hash with dashes) on the spark explorer', async () => {
      const { getByTestId } = await renderScreenWithTx(broadcastedOnChainTx(SPARK_TX_ID));

      await fireEvent.press(getByTestId('arrow-square-out'));

      expect(openURLSpy).toHaveBeenCalledWith(`https://sparkscan.io/tx/${SPARK_TX_ID}`);
    });

    it('copies the transaction hash, description and internal id', async () => {
      const { getAllByTestId } = await renderScreenWithTx(broadcastedOnChainTx(ONCHAIN_TX_HASH));

      // rows in render order: transaction hash, description, Blink internal id
      const copyIcons = getAllByTestId('copy-paste');
      expect(copyIcons).toHaveLength(3);
      for (const icon of copyIcons) await fireEvent.press(icon);

      expect(copiedContents()).toEqual([ONCHAIN_TX_HASH, 'some description', TX_ID]);
    });
  });

  describe('lightning transaction', () => {
    it('opens the payment request in the lightning decoder', async () => {
      const { getByTestId } = await renderScreenWithTx(lightningTx);

      await fireEvent.press(getByTestId('arrow-square-out'));

      expect(openURLSpy).toHaveBeenCalledWith(
        `https://dev.blink.sv/decode?invoice=${LN_PAYMENT_REQUEST}`,
      );
    });

    it('copies description, payment hash, preimage, payment request and internal id', async () => {
      const { getAllByTestId } = await renderScreenWithTx(lightningTx);

      // rows in render order: description, hash, preimage, payment request,
      // Blink internal id
      const copyIcons = getAllByTestId('copy-paste');
      expect(copyIcons).toHaveLength(5);
      for (const icon of copyIcons) await fireEvent.press(icon);

      expect(copiedContents()).toEqual([
        'some description',
        LN_PAYMENT_HASH,
        LN_PRE_IMAGE,
        LN_PAYMENT_REQUEST,
        TX_ID,
      ]);
    });
  });

  // A row with a copy or explorer icon is a press target, so it keeps the tappable
  // surfaceInteractive; a row with nothing to press takes the surfaceStatic (blink-wip#1871).
  describe('row surface', () => {
    it('keeps the copy rows surfaceInteractive and paints a row without icons surfaceStatic', async () => {
      const { getAllByTestId, getByText } = await renderScreenWithTx(
        broadcastedOnChainTx(ONCHAIN_TX_HASH),
      );

      expect(surfaceColor(getByText('some description'))).toBe('#f5f5f5');
      expect(surfaceColor(getAllByTestId('copy-paste')[0])).toBe('#f5f5f5');
      expect(surfaceColor(getByText('OnChain'))).toBe('#f9f9f9');
    });
  });
});

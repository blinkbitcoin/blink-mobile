import { fireEvent, render } from '@testing-library/react-native';
import { Linking, PixelRatio } from 'react-native';

import { TransactionDetailScreen } from '@app/screens/transaction-detail-screen/transaction-detail-screen';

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
// The close button is a BlinkIconButton; the shared mock reduces it to a plain Pressable.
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
jest.mock('@app/hooks/use-transaction-note-to-self', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockTransactionNoteToSelf(),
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

jest.mock('@app/components/transaction-date', () => ({
  TransactionDate: () => null,
  formatDateForTransaction: () => '24 Jul 2024, 06:26',
}));

jest.mock('@app/components/atomic/blink-info', () => ({
  BlinkInfo: () => null,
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

let mockIsSelfCustodial = false;
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: mockIsSelfCustodial, wallets: [] }),
}));

const mockNoTransactions: unknown[] = [];
jest.mock('@app/self-custodial/hooks/use-self-custodial-transaction-fragments', () => ({
  useSelfCustodialTransactionFragments: () => mockNoTransactions,
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ allTransactions: mockNoTransactions }),
}));

// Rows have test IDs of their own; only the buttons found by label get a copy.
jest.mock('@app/i18n/i18n-react', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockI18n({
    'TransactionDetailScreen.openInExplorer': 'open-in-explorer',
    'TransactionDetailScreen.openInDecoder': 'open-in-decoder',
    'common.lightning': 'Lightning',
  }),
);

const ONCHAIN_TX_HASH = '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b';
const SPARK_TX_ID = '0196fe12-7fca-7d55-8d9d-1af6f9f0e7b9';
const LN_PAYMENT_HASH = '0001020304050607080900010203040506070809000102030405060708090102';
const LN_PRE_IMAGE = '6bb1e9a3bf6bcbe27a0c1f3a4b7a6a3b4b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e';
const LN_PAYMENT_REQUEST = 'lnbc10u1p0example000payment000request000string';
const TX_ID = 'tx-1';
const ONCHAIN_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';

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
  memo: 'some description',
};

const broadcastedOnChainTx = (transactionHash: string, address = '') => ({
  data: {
    ...baseTx,
    settlementVia: {
      __typename: 'SettlementViaOnChain',
      transactionHash,
      arrivalInMempoolEstimatedAt: null,
    },
    initiationVia: { __typename: 'InitiationViaOnChain', address },
  },
});

const intraLedgerTx = {
  data: {
    ...baseTx,
    settlementVia: {
      __typename: 'SettlementViaIntraLedger',
      counterPartyUsername: 'alice',
      counterPartyWalletId: 'wallet-alice',
      preImage: null,
    },
    initiationVia: {
      __typename: 'InitiationViaIntraLedger',
      counterPartyUsername: 'alice',
      counterPartyWalletId: 'wallet-alice',
    },
  },
};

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

// Every Advanced row copies when tapped anywhere on it; its copy icon is only the cue.
// Message and Sender/Recipient copy the same way, without an icon.
// One button under the Advanced card opens the payment: the Bitcoin transaction on
// the block explorer, else the Spark transfer on sparkscan, else the invoice in the
// Lightning decoder.
describe('TransactionDetailScreen row actions', () => {
  const openURLSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

  beforeEach(async () => {
    openURLSpy.mockClear();
    mockCopyToClipboard.mockClear();
    mockIsSelfCustodial = false;
  });

  const renderExpanded = async (tx: unknown) => {
    const screen = await renderScreenWithTx(tx);
    await fireEvent.press(screen.getByTestId('advanced'));
    return screen;
  };

  describe('broadcasted onchain transaction', () => {
    it('opens the transaction hash on the block explorer', async () => {
      const { getByLabelText } = await renderExpanded(broadcastedOnChainTx(ONCHAIN_TX_HASH));

      await fireEvent.press(getByLabelText('open-in-explorer'));

      expect(openURLSpy).toHaveBeenCalledWith(`https://mempool.space/tx/${ONCHAIN_TX_HASH}`);
    });

    it('copies the transaction hash and internal id when their rows are tapped', async () => {
      const { getByTestId } = await renderExpanded(broadcastedOnChainTx(ONCHAIN_TX_HASH));

      await fireEvent.press(getByTestId('transaction-id'));
      await fireEvent.press(getByTestId('internal-id'));

      expect(copiedContents()).toEqual([ONCHAIN_TX_HASH, TX_ID]);
      expect(openURLSpy).not.toHaveBeenCalled();
    });

    it('keeps each technical value on one line, cut in the middle', async () => {
      const { getByText } = await renderExpanded(broadcastedOnChainTx(ONCHAIN_TX_HASH));

      const value = getByText(ONCHAIN_TX_HASH);
      expect(value.props.numberOfLines).toBe(1);
      expect(value.props.ellipsizeMode).toBe('middle');
    });

    // Android draws bold text wider than it measures it, so a native cut to the exact
    // width loses its first glyph; the row cuts the middle itself, with room to spare.
    it('cuts the middle itself once its box is measured, and still copies it whole', async () => {
      const fontScale = jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1);
      const { getByText, getByTestId } = await renderExpanded(
        broadcastedOnChainTx(ONCHAIN_TX_HASH),
      );

      await fireEvent(getByText(ONCHAIN_TX_HASH), 'layout', {
        nativeEvent: { layout: { width: 150, height: 18, x: 0, y: 0 } },
      });

      // 150 / (12 × 0.6) = 20 glyphs: 10 + "…" + 9
      expect(
        getByText(`${ONCHAIN_TX_HASH.slice(0, 10)}…${ONCHAIN_TX_HASH.slice(-9)}`),
      ).toBeTruthy();
      await fireEvent.press(getByTestId('transaction-id'));
      expect(copiedContents()).toEqual([ONCHAIN_TX_HASH]);
      fontScale.mockRestore();
    });

    it('shows the Bitcoin address first and copies it from its row', async () => {
      const { getByTestId } = await renderExpanded(
        broadcastedOnChainTx(ONCHAIN_TX_HASH, ONCHAIN_ADDRESS),
      );

      await fireEvent.press(getByTestId('address'));

      expect(copiedContents()).toEqual([ONCHAIN_ADDRESS]);
    });

    it('leaves the Bitcoin address out when the payment has none', async () => {
      const { queryByTestId } = await renderExpanded(broadcastedOnChainTx(ONCHAIN_TX_HASH));

      expect(queryByTestId('address')).toBeNull();
    });
  });

  describe('self-custodial onchain transaction', () => {
    it('shows the Spark transfer ID and opens it on sparkscan', async () => {
      mockIsSelfCustodial = true;
      const { getByLabelText, getByTestId, queryByTestId } = await renderExpanded(
        broadcastedOnChainTx(SPARK_TX_ID),
      );

      expect(queryByTestId('transaction-id')).toBeNull();
      expect(queryByTestId('internal-id')).toBeNull();
      await fireEvent.press(getByTestId('spark-transfer-id'));
      await fireEvent.press(getByLabelText('open-in-explorer'));

      expect(copiedContents()).toEqual([SPARK_TX_ID]);
      expect(openURLSpy).toHaveBeenCalledWith(`https://sparkscan.io/tx/${SPARK_TX_ID}`);
    });
  });

  describe('lightning transaction', () => {
    it('shows a dash, not "Invoice", for an invoice paid without a memo', async () => {
      const { getByTestId, getByText, queryByText } = await renderScreenWithTx({
        data: { ...lightningTx.data, memo: null },
      });

      expect(getByText('-')).toBeTruthy();
      expect(queryByText('Invoice')).toBeNull();
      await fireEvent.press(getByTestId('message'));

      expect(copiedContents()).toEqual([]);
    });

    it('opens the payment request in the lightning decoder', async () => {
      const { getByLabelText, queryByLabelText } = await renderExpanded(lightningTx);

      expect(queryByLabelText('open-in-explorer')).toBeNull();
      await fireEvent.press(getByLabelText('open-in-decoder'));

      expect(openURLSpy).toHaveBeenCalledWith(
        `https://dev.blink.sv/decode?invoice=${LN_PAYMENT_REQUEST}`,
      );
    });

    it('copies payment hash, preimage, payment request and internal id', async () => {
      const { getByTestId } = await renderExpanded(lightningTx);

      await fireEvent.press(getByTestId('hash'));
      await fireEvent.press(getByTestId('preimage'));
      await fireEvent.press(getByTestId('payment-request'));
      await fireEvent.press(getByTestId('internal-id'));

      expect(copiedContents()).toEqual([LN_PAYMENT_HASH, LN_PRE_IMAGE, LN_PAYMENT_REQUEST, TX_ID]);
      expect(openURLSpy).not.toHaveBeenCalled();
    });

    it('keeps the technical rows folded away until Advanced is opened', async () => {
      const { queryByTestId } = await renderScreenWithTx(lightningTx);

      expect(queryByTestId('hash')).toBeNull();
      expect(queryByTestId('payment-request')).toBeNull();
    });
  });

  // A row with a copy or explorer icon is a press target, so it keeps the tappable
  // surfaceInteractive; a row with nothing to press takes the surfaceStatic (blink-wip#1871).
  describe('intraledger transaction', () => {
    it("copies the recipient's username when its row is tapped", async () => {
      const { getByTestId } = await renderScreenWithTx(intraLedgerTx);

      await fireEvent.press(getByTestId('recipient'));

      expect(copiedContents()).toEqual(['alice']);
    });

    it('copies the message when its row is tapped', async () => {
      const { getByTestId } = await renderScreenWithTx(intraLedgerTx);

      await fireEvent.press(getByTestId('message'));

      expect(copiedContents()).toEqual(['some description']);
    });

    // The list's stand-ins ("To alice", "Invoice") are never a message
    [null, '', '   '].forEach((memo) => {
      it(`shows a dash for a payment whose memo is ${JSON.stringify(memo)}, and copies nothing`, async () => {
        const { getByTestId, getByText, queryByText } = await renderScreenWithTx({
          data: { ...intraLedgerTx.data, memo },
        });

        expect(getByText('-')).toBeTruthy();
        expect(queryByText(/to alice/i)).toBeNull();
        await fireEvent.press(getByTestId('message'));

        expect(copiedContents()).toEqual([]);
      });
    });
  });

  describe('row surface', () => {
    /** The rows sit on the static details and Advanced cards; a copy row shows it can be
     *  tapped by its icon, not by its fill. */
    it('paints copy rows and plain rows on the static card', async () => {
      const { getByText } = await renderExpanded(lightningTx);

      expect(surfaceColor(getByText('some description'))).toBe('#f9f9f9');
      expect(surfaceColor(getByText(LN_PAYMENT_HASH))).toBe('#f9f9f9');
      expect(surfaceColor(getByText('Lightning'))).toBe('#f9f9f9');
    });
  });
});

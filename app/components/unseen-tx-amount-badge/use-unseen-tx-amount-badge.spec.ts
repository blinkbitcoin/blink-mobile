import { useUnseenTxAmountBadge } from '@app/components/unseen-tx-amount-badge';

import { type TransactionFragment, TxDirection } from '@app/graphql/generated';
import { renderHook } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockPriceConverter = jest.fn();
const mockConvertMoneyAmount = jest.fn<typeof mockPriceConverter | undefined, []>(
  () => mockPriceConverter,
);

jest.mock('@react-navigation/native', () => {
  return {
    useNavigation: () => ({ navigate: mockNavigate }),
  };
});

type FormatCurrencyArgs = {
  amountInMajorUnits: string;
  currency: string;
};

type FormatMoneyAmountArgs = {
  moneyAmount: { amount: number; currency: string };
};

jest.mock('@app/hooks', () => {
  const formatters = {
    formatCurrency: ({ amountInMajorUnits, currency }: FormatCurrencyArgs) =>
      `${currency} ${amountInMajorUnits}`,
    formatMoneyAmount: ({ moneyAmount }: FormatMoneyAmountArgs) =>
      `${moneyAmount.currency} ${moneyAmount.amount}`,
  };
  return {
    useDisplayCurrency: () => formatters,
    usePriceConversion: () => ({ convertMoneyAmount: mockConvertMoneyAmount() }),
  };
});

type ToWalletAmountArgs = {
  amount: number;
  currency: string;
};

jest.mock('@app/types/amounts', () => {
  return {
    toWalletAmount: ({ amount, currency }: ToWalletAmountArgs) => ({ amount, currency }),
  };
});

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    feeReimbursementMemo: 'fee reimbursement',
  }),
}));

const mockReadQuery = jest.fn(() => null as unknown);

jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => ({
    readQuery: mockReadQuery,
  }),
}));

const tx = (overrides: Partial<TransactionFragment>): TransactionFragment =>
  ({
    __typename: 'Transaction',
    id: 'txid',
    status: 'SUCCESS',
    createdAt: 0,
    direction: TxDirection.Receive,
    settlementAmount: 123,
    settlementFee: 0,
    settlementDisplayFee: '',
    settlementCurrency: 'BTC',
    settlementDisplayAmount: '',
    settlementDisplayCurrency: '',
    settlementPrice: {
      __typename: 'PriceOfOneSettlementMinorUnitInDisplayMinorUnit',
      base: 0,
      offset: 0,
      currencyUnit: '',
      formattedAmount: '',
    },
    initiationVia: {
      __typename: 'InitiationViaLn',
      paymentHash: '',
      paymentRequest: '',
    },
    settlementVia: {
      __typename: 'SettlementViaLn',
      preImage: null,
    },
    ...overrides,
  }) as TransactionFragment;

describe('useUnseenTxAmountBadge', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConvertMoneyAmount.mockReturnValue(mockPriceConverter);
  });

  it('falls back to the cached custodial transactions when none are provided', async () => {
    mockReadQuery.mockReturnValue({
      me: {
        defaultAccount: {
          pendingIncomingTransactions: [tx({ id: 'cached', createdAt: 9 })],
          transactions: { edges: [] },
        },
      },
    });

    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(result.current.latestUnseenTx?.id).toBe('cached');
  });

  it('never reads the custodial cache for a self-custodial account', async () => {
    mockReadQuery.mockReturnValue({
      me: {
        defaultAccount: {
          pendingIncomingTransactions: [tx({ id: 'cached', createdAt: 9 })],
          transactions: { edges: [] },
        },
      },
    });

    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [],
        isSelfCustodial: true,
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(mockReadQuery).not.toHaveBeenCalled();
    expect(result.current.latestUnseenTx).toBeUndefined();
  });

  it('returns null when nothing unseen', async () => {
    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [tx({ id: 'a', createdAt: 1 })],
        hasUnseenBtcTx: false,
        hasUnseenUsdTx: false,
      }),
    );

    expect(result.current.latestUnseenTx).toBeUndefined();
    expect(result.current.unseenAmountText).toBeNull();
  });

  /** The badge and the seen state share one eligibility predicate, so a transaction the
   *  seen state never counts must not be the one the badge announces: a zero settlement
   *  has no amount to show, and a fee reimbursement echoes a send already announced. */
  it('announces nothing when the only unseen transactions are not announceable', async () => {
    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [
          tx({ id: 'zero', createdAt: 1, settlementAmount: 0 }),
          tx({ id: 'reimbursement', createdAt: 2, memo: 'Fee Reimbursement' }),
        ],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(result.current.latestUnseenTx).toBeUndefined();
    expect(result.current.unseenAmountText).toBeNull();
  });

  it('picks most recent by createdAt', async () => {
    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [tx({ id: 'old', createdAt: 1 }), tx({ id: 'new', createdAt: 2 })],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(result.current.latestUnseenTx?.id).toBe('new');
  });

  it('keeps the most recent when the newest is not the last in the list', async () => {
    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [tx({ id: 'new', createdAt: 2 }), tx({ id: 'old', createdAt: 1 })],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(result.current.latestUnseenTx?.id).toBe('new');
  });

  /** A transaction can be announceable and still have nothing printable: the badge shows a
   *  figure, so without one there is no badge to show. */
  it('announces no text when neither the display nor the raw amount can be formatted', async () => {
    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [
          tx({
            id: 'unformattable',
            createdAt: 1,
            settlementAmount: null as unknown as number,
            settlementDisplayAmount: null as unknown as string,
            settlementDisplayCurrency: '',
          }),
        ],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(result.current.latestUnseenTx?.id).toBe('unformattable');
    expect(result.current.unseenAmountText).toBeNull();
  });

  it('ignores currencies without unseen txs', async () => {
    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [
          tx({ id: 'btc-latest', createdAt: 2, settlementCurrency: 'BTC' }),
          tx({ id: 'usd-latest', createdAt: 3, settlementCurrency: 'USD' }),
        ],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(result.current.latestUnseenTx?.id).toBe('btc-latest');
  });

  it('prefixes + for receive and not for send', async () => {
    const { result: receiveResult } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [
          tx({
            id: 'r',
            createdAt: 1,
            direction: TxDirection.Receive,
            settlementCurrency: 'USD',
            settlementDisplayAmount: '5',
            settlementDisplayCurrency: 'USD',
          }),
        ],
        hasUnseenBtcTx: false,
        hasUnseenUsdTx: true,
      }),
    );

    expect(receiveResult.current.unseenAmountText).toBe('+USD 5');

    const { result: sendResult } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [
          tx({
            id: 's',
            createdAt: 1,
            direction: TxDirection.Send,
            settlementAmount: 10,
            settlementCurrency: 'BTC' as TransactionFragment['settlementCurrency'],
          }),
        ],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(sendResult.current.unseenAmountText).toBe('BTC 10');
  });

  describe('a self-custodial amount', () => {
    const unpriced = tx({
      id: 'receive',
      createdAt: 1,
      settlementAmount: 10,
      settlementDisplayAmount: '10',
      settlementDisplayCurrency: 'BTC',
    });
    const priced = tx({
      id: 'receive',
      createdAt: 1,
      settlementAmount: 10,
      settlementDisplayAmount: '0.01',
      settlementDisplayCurrency: 'USD',
    });

    it('is not announced without a price', async () => {
      mockConvertMoneyAmount.mockReturnValue(undefined);

      const { result } = await renderHook(() =>
        useUnseenTxAmountBadge({
          transactions: [unpriced],
          isSelfCustodial: true,
          hasUnseenBtcTx: true,
          hasUnseenUsdTx: false,
        }),
      );

      expect(result.current.latestUnseenTx?.id).toBe('receive');
      expect(result.current.unseenAmountText).toBeNull();
    });

    it('is announced in the display currency once the price arrives', async () => {
      mockConvertMoneyAmount.mockReturnValue(undefined);

      const { result, rerender } = await renderHook(
        ({ transactions }: { transactions: TransactionFragment[] }) =>
          useUnseenTxAmountBadge({
            transactions,
            isSelfCustodial: true,
            hasUnseenBtcTx: true,
            hasUnseenUsdTx: false,
          }),
        { initialProps: { transactions: [unpriced] } },
      );

      expect(result.current.unseenAmountText).toBeNull();

      mockConvertMoneyAmount.mockReturnValue(mockPriceConverter);
      await rerender({ transactions: [priced] });

      expect(result.current.unseenAmountText).toBe('+USD 0.01');
    });

    it('holds a send back until the price arrives', async () => {
      const transactions = [
        tx({
          id: 'send',
          createdAt: 1,
          direction: TxDirection.Send,
          settlementDisplayAmount: '0.01',
          settlementDisplayCurrency: 'USD',
        }),
      ];
      mockConvertMoneyAmount.mockReturnValue(undefined);

      const { result, rerender } = await renderHook(() =>
        useUnseenTxAmountBadge({
          transactions,
          isSelfCustodial: true,
          hasUnseenBtcTx: true,
          hasUnseenUsdTx: false,
        }),
      );

      expect(result.current.unseenAmountText).toBeNull();

      mockConvertMoneyAmount.mockReturnValue(mockPriceConverter);
      await rerender({});

      expect(result.current.unseenAmountText).toBe('USD 0.01');
    });
  });

  it('never holds a custodial amount back for the price', async () => {
    mockConvertMoneyAmount.mockReturnValue(undefined);

    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [
          tx({
            id: 'receive',
            createdAt: 1,
            settlementDisplayAmount: '0.06',
            settlementDisplayCurrency: 'USD',
          }),
        ],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    expect(result.current.unseenAmountText).toBe('+USD 0.06');
  });

  it('navigates to transactionDetail for the transaction it is given', async () => {
    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [tx({ id: 'navigate-me', createdAt: 10 })],
        hasUnseenBtcTx: true,
        hasUnseenUsdTx: false,
      }),
    );

    result.current.navigateToTransaction('navigate-me');

    expect(mockNavigate).toHaveBeenCalledWith('transactionDetail', {
      txid: 'navigate-me',
    });
  });

  it('does not navigate without a transaction to open', async () => {
    const { result } = await renderHook(() =>
      useUnseenTxAmountBadge({
        transactions: [],
        hasUnseenBtcTx: false,
        hasUnseenUsdTx: false,
      }),
    );

    result.current.navigateToTransaction('');

    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

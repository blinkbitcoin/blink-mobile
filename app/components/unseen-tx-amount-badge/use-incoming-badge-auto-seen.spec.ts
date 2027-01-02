import { useIncomingBadgeAutoSeen } from '@app/components/unseen-tx-amount-badge/use-incoming-badge-auto-seen';

import { type TransactionFragment, TxDirection, WalletCurrency } from '@app/graphql/generated';
import { act, renderHook } from '@testing-library/react-native';

const EXIT_ANIMATION_MS = 180;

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
    settlementCurrency: WalletCurrency.Btc,
    settlementDisplayAmount: '',
    settlementDisplayCurrency: '',
    ...overrides,
  }) as TransactionFragment;

type AutoSeenProps = {
  isFocused: boolean;
  isOutgoing: boolean | undefined;
  tx?: TransactionFragment;
  amountText: string | null;
  delayMs?: number;
  markTxSeen: (currency: WalletCurrency) => void;
};

describe('useIncomingBadgeAutoSeen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const defaultProps = {
    isFocused: true,
    isOutgoing: false,
    tx: tx({}),
    amountText: '+BTC 123',
    delayMs: 5000,
    markTxSeen: jest.fn(),
  };

  it('marks the transaction seen as soon as the badge is announced', async () => {
    const markTxSeen = jest.fn();
    const { result } = await renderHook(() =>
      useIncomingBadgeAutoSeen({ ...defaultProps, markTxSeen }),
    );

    expect(markTxSeen).toHaveBeenCalledWith(WalletCurrency.Btc);
    expect(markTxSeen).toHaveBeenCalledTimes(1);
    expect(result.current.visible).toBe(true);
  });

  it('keeps the announcement while the badge is on screen and releases it after the exit animation', async () => {
    const markTxSeen = jest.fn();
    const { result } = await renderHook(() =>
      useIncomingBadgeAutoSeen({ ...defaultProps, markTxSeen }),
    );

    expect(result.current.announcement).toEqual({
      txId: 'txid',
      currency: WalletCurrency.Btc,
      amountText: '+BTC 123',
    });

    await act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(result.current.visible).toBe(false);
    expect(result.current.announcement).not.toBeNull();

    await act(() => {
      jest.advanceTimersByTime(EXIT_ANIMATION_MS);
    });

    expect(result.current.announcement).toBeNull();
  });

  it('holds what it announced after the transaction stops being unseen', async () => {
    const markTxSeen = jest.fn();
    const { result, rerender } = await renderHook(
      (props: AutoSeenProps) => useIncomingBadgeAutoSeen(props),
      { initialProps: { ...defaultProps, markTxSeen } as AutoSeenProps },
    );

    /** What marking seen does to the caller: there is no unseen transaction left to
     *  derive the badge from, and the badge still has to finish its display. */
    await rerender({
      ...defaultProps,
      tx: undefined,
      amountText: null,
      isOutgoing: undefined,
      markTxSeen,
    });

    expect(result.current.visible).toBe(true);
    expect(result.current.announcement?.amountText).toBe('+BTC 123');
    expect(result.current.announcement?.txId).toBe('txid');
  });

  it('announces the same transaction only once', async () => {
    const markTxSeen = jest.fn();
    const { rerender } = await renderHook(
      (props: AutoSeenProps) => useIncomingBadgeAutoSeen(props),
      {
        initialProps: { ...defaultProps, markTxSeen } as AutoSeenProps,
      },
    );

    await rerender({ ...defaultProps, tx: tx({}), markTxSeen });
    await rerender({ ...defaultProps, tx: tx({}), markTxSeen });

    await act(() => {
      jest.advanceTimersByTime(5000 + EXIT_ANIMATION_MS);
    });

    expect(markTxSeen).toHaveBeenCalledTimes(1);
  });

  it('announces a later transaction that arrives after the first one', async () => {
    const markTxSeen = jest.fn();
    const { result, rerender } = await renderHook(
      (props: AutoSeenProps) => useIncomingBadgeAutoSeen(props),
      { initialProps: { ...defaultProps, markTxSeen } as AutoSeenProps },
    );

    await act(() => {
      jest.advanceTimersByTime(5000);
    });
    await act(() => {
      jest.advanceTimersByTime(EXIT_ANIMATION_MS);
    });

    await rerender({
      ...defaultProps,
      tx: tx({ id: 'txid-2', settlementCurrency: WalletCurrency.Usd }),
      amountText: '+USD 5',
      markTxSeen,
    });

    expect(markTxSeen).toHaveBeenLastCalledWith(WalletCurrency.Usd);
    expect(markTxSeen).toHaveBeenCalledTimes(2);
    expect(result.current.announcement?.txId).toBe('txid-2');
  });

  it('does not overwrite a badge that is still on screen', async () => {
    const markTxSeen = jest.fn();
    const { result, rerender } = await renderHook(
      (props: AutoSeenProps) => useIncomingBadgeAutoSeen(props),
      { initialProps: { ...defaultProps, markTxSeen } as AutoSeenProps },
    );

    /** What marking the first one seen does when both wallets have something unseen: the
     *  second currency becomes the newest unseen transaction right away. */
    await rerender({
      ...defaultProps,
      tx: tx({ id: 'txid-2', settlementCurrency: WalletCurrency.Usd }),
      amountText: '+USD 5',
      markTxSeen,
    });

    expect(result.current.announcement?.txId).toBe('txid');
    expect(markTxSeen).toHaveBeenCalledTimes(1);

    await act(() => {
      jest.advanceTimersByTime(5000);
    });
    await act(() => {
      jest.advanceTimersByTime(EXIT_ANIMATION_MS);
    });

    expect(result.current.announcement?.txId).toBe('txid-2');
    expect(markTxSeen).toHaveBeenLastCalledWith(WalletCurrency.Usd);
  });

  it('does not announce outgoing transactions', async () => {
    const markTxSeen = jest.fn();
    const { result } = await renderHook(() =>
      useIncomingBadgeAutoSeen({ ...defaultProps, isOutgoing: true, markTxSeen }),
    );

    expect(markTxSeen).not.toHaveBeenCalled();
    expect(result.current.announcement).toBeNull();
  });

  it('does not announce when isOutgoing is undefined', async () => {
    const markTxSeen = jest.fn();
    await renderHook(() =>
      useIncomingBadgeAutoSeen({ ...defaultProps, isOutgoing: undefined, markTxSeen }),
    );

    expect(markTxSeen).not.toHaveBeenCalled();
  });

  it('does not announce when the screen is not focused', async () => {
    const markTxSeen = jest.fn();
    await renderHook(() =>
      useIncomingBadgeAutoSeen({ ...defaultProps, isFocused: false, markTxSeen }),
    );

    expect(markTxSeen).not.toHaveBeenCalled();
  });

  it('does not announce without a transaction', async () => {
    const markTxSeen = jest.fn();
    await renderHook(() =>
      useIncomingBadgeAutoSeen({ ...defaultProps, tx: undefined, markTxSeen }),
    );

    expect(markTxSeen).not.toHaveBeenCalled();
  });

  it('does not announce before the amount can be formatted', async () => {
    const markTxSeen = jest.fn();
    const { result, rerender } = await renderHook(
      (props: AutoSeenProps) => useIncomingBadgeAutoSeen(props),
      {
        initialProps: { ...defaultProps, amountText: null, markTxSeen } as AutoSeenProps,
      },
    );

    expect(markTxSeen).not.toHaveBeenCalled();

    await rerender({ ...defaultProps, markTxSeen });

    expect(markTxSeen).toHaveBeenCalledWith(WalletCurrency.Btc);
    expect(result.current.announcement?.amountText).toBe('+BTC 123');
  });

  it('announces when the screen regains focus', async () => {
    const markTxSeen = jest.fn();
    const { rerender } = await renderHook(
      (props: AutoSeenProps) => useIncomingBadgeAutoSeen(props),
      {
        initialProps: { ...defaultProps, isFocused: false, markTxSeen } as AutoSeenProps,
      },
    );

    await act(() => {
      jest.advanceTimersByTime(10000);
    });

    expect(markTxSeen).not.toHaveBeenCalled();

    await rerender({ ...defaultProps, isFocused: true, markTxSeen });

    expect(markTxSeen).toHaveBeenCalledWith(WalletCurrency.Btc);
  });

  it('respects a custom delayMs for how long the badge stays up', async () => {
    const markTxSeen = jest.fn();
    const { result } = await renderHook(() =>
      useIncomingBadgeAutoSeen({ ...defaultProps, delayMs: 2000, markTxSeen }),
    );

    await act(() => {
      jest.advanceTimersByTime(1999);
    });

    expect(result.current.visible).toBe(true);

    await act(() => {
      jest.advanceTimersByTime(1);
    });

    expect(result.current.visible).toBe(false);
  });
});

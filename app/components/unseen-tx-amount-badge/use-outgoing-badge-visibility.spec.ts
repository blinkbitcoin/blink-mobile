import { useOutgoingBadgeVisibility } from '@app/components/unseen-tx-amount-badge';
import { act, renderHook } from '@testing-library/react-native';

describe('useOutgoingBadgeVisibility', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns false initially', async () => {
    const { result } = await renderHook(() =>
      useOutgoingBadgeVisibility({
        txId: 'tx-1',
        isOutgoing: true,
        amountText: '$10',
      }),
    );

    expect(result.current).toBe(false);
  });

  it('returns false when isOutgoing is false', async () => {
    const { result } = await renderHook(() =>
      useOutgoingBadgeVisibility({
        txId: 'tx-1',
        isOutgoing: false,
        amountText: '$10',
      }),
    );

    await act(() => {
      jest.advanceTimersByTime(100);
    });

    expect(result.current).toBe(false);
  });

  it('returns false when amountText is null', async () => {
    const { result } = await renderHook(() =>
      useOutgoingBadgeVisibility({
        txId: 'tx-1',
        isOutgoing: true,
        amountText: null,
      }),
    );

    await act(() => {
      jest.advanceTimersByTime(100);
    });

    expect(result.current).toBe(false);
  });

  it('becomes visible after 50ms delay', async () => {
    const { result } = await renderHook(() =>
      useOutgoingBadgeVisibility({
        txId: 'tx-1',
        isOutgoing: true,
        amountText: '$10',
      }),
    );

    expect(result.current).toBe(false);

    await act(() => {
      jest.advanceTimersByTime(50);
    });

    expect(result.current).toBe(true);
  });

  it('hides after ttlMs and calls onHide', async () => {
    const onHide = jest.fn();
    const ttlMs = 3000;

    const { result } = await renderHook(() =>
      useOutgoingBadgeVisibility({
        txId: 'tx-1',
        isOutgoing: true,
        amountText: '$10',
        ttlMs,
        onHide,
      }),
    );

    await act(() => {
      jest.advanceTimersByTime(50);
    });

    expect(result.current).toBe(true);
    expect(onHide).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(ttlMs);
    });

    expect(result.current).toBe(false);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('cleans up timeouts on unmount', async () => {
    const onHide = jest.fn();

    const { unmount } = await renderHook(() =>
      useOutgoingBadgeVisibility({
        txId: 'tx-1',
        isOutgoing: true,
        amountText: '$10',
        onHide,
      }),
    );

    await act(() => {
      jest.advanceTimersByTime(25);
    });

    await unmount();

    await act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(onHide).not.toHaveBeenCalled();
  });

  it('restarts timers when txId changes', async () => {
    const onHide = jest.fn();
    const ttlMs = 1000;

    const { rerender } = await renderHook(
      ({ txId }: { txId: string }) =>
        useOutgoingBadgeVisibility({
          txId,
          isOutgoing: true,
          amountText: '$10',
          ttlMs,
          onHide,
        }),
      { initialProps: { txId: 'tx-1' } },
    );

    // Show badge for first tx
    await act(() => {
      jest.advanceTimersByTime(50);
    });

    // Change txId before hide timeout - this cleans up old timers
    await rerender({ txId: 'tx-2' });

    // The interrupted first tx is marked seen on cleanup, the second on its own timer
    await act(() => {
      jest.advanceTimersByTime(50 + ttlMs);
    });

    expect(onHide).toHaveBeenCalledTimes(2);
  });

  /** A send replaced by a newer one before its timer fires was still shown, so it owes the
   *  same mark-seen. Without it the first send stays unseen until its detail is opened. */
  it('marks a shown badge seen when a newer transaction supersedes it', async () => {
    const onHide = jest.fn();

    const { rerender } = await renderHook(
      ({ txId, amountText }: { txId: string; amountText: string }) =>
        useOutgoingBadgeVisibility({
          txId,
          isOutgoing: true,
          amountText,
          ttlMs: 5000,
          onHide,
        }),
      { initialProps: { txId: 'tx-btc', amountText: '-0.001 BTC' } },
    );

    await act(() => {
      jest.advanceTimersByTime(50);
    });
    expect(onHide).not.toHaveBeenCalled();

    await rerender({ txId: 'tx-usd', amountText: '-$5.00' });

    expect(onHide).toHaveBeenCalledTimes(1);
  });

  /** The flag that makes the above work must not reach a badge that never painted: that is
   *  the one parked behind an incoming announcement, and marking it would hide a
   *  transaction the user was never shown. */
  it('does not mark a badge seen when it is superseded before it paints', async () => {
    const onHide = jest.fn();

    const { rerender } = await renderHook(
      ({ txId }: { txId: string }) =>
        useOutgoingBadgeVisibility({
          txId,
          isOutgoing: true,
          amountText: '$10',
          onHide,
        }),
      { initialProps: { txId: 'tx-1' } },
    );

    await act(() => {
      jest.advanceTimersByTime(25);
    });

    await rerender({ txId: 'tx-2' });

    expect(onHide).not.toHaveBeenCalled();
  });

  it('does not mark a badge seen when it is parked before it paints', async () => {
    const onHide = jest.fn();

    const { rerender } = await renderHook(
      ({ isOutgoing }: { isOutgoing: boolean }) =>
        useOutgoingBadgeVisibility({
          txId: 'tx-1',
          isOutgoing,
          amountText: '$10',
          onHide,
        }),
      { initialProps: { isOutgoing: true } },
    );

    await act(() => {
      jest.advanceTimersByTime(25);
    });

    await rerender({ isOutgoing: false });

    expect(onHide).not.toHaveBeenCalled();
  });

  it('marks a shown badge seen when it is parked behind an incoming announcement', async () => {
    const onHide = jest.fn();

    const { rerender } = await renderHook(
      ({ isOutgoing }: { isOutgoing: boolean }) =>
        useOutgoingBadgeVisibility({
          txId: 'tx-1',
          isOutgoing,
          amountText: '$10',
          onHide,
        }),
      { initialProps: { isOutgoing: true } },
    );

    await act(() => {
      jest.advanceTimersByTime(50);
    });

    await rerender({ isOutgoing: false });

    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('marks a shown badge seen on unmount', async () => {
    const onHide = jest.fn();

    const { unmount } = await renderHook(() =>
      useOutgoingBadgeVisibility({
        txId: 'tx-1',
        isOutgoing: true,
        amountText: '$10',
        onHide,
      }),
    );

    await act(() => {
      jest.advanceTimersByTime(50);
    });

    await unmount();

    expect(onHide).toHaveBeenCalledTimes(1);
  });

  /** A hide already paid for must not be paid twice: the second call would mark whatever
   *  transaction is latest by then, which may be one the badge never announced. */
  it('does not mark seen a second time after the hide timer already did', async () => {
    const onHide = jest.fn();
    const ttlMs = 1000;

    const { rerender } = await renderHook(
      ({ txId }: { txId: string }) =>
        useOutgoingBadgeVisibility({
          txId,
          isOutgoing: true,
          amountText: '$10',
          ttlMs,
          onHide,
        }),
      { initialProps: { txId: 'tx-1' } },
    );

    await act(() => {
      jest.advanceTimersByTime(50 + ttlMs);
    });
    expect(onHide).toHaveBeenCalledTimes(1);

    await rerender({ txId: 'tx-1-again' });

    expect(onHide).toHaveBeenCalledTimes(1);
  });
});

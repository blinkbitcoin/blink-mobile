import { AMOUNT_BADGE_ANIMATION, useBadgeSlotContent } from '@app/components/amount-badge';
import { act, renderHook } from '@testing-library/react-native';

const renderSlot = async (props: Parameters<typeof useBadgeSlotContent>[0]) =>
  renderHook((p: Parameters<typeof useBadgeSlotContent>[0]) => useBadgeSlotContent(p), {
    initialProps: props,
  });

describe('useBadgeSlotContent', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('gives the slot to the pending row when nothing transient is showing', async () => {
    const { result } = await renderSlot({ showUnseenBadge: false, hasPendingAmount: true });

    expect(result.current).toBe('pending');
  });

  it('leaves the slot empty when there is nothing to show', async () => {
    const { result } = await renderSlot({ showUnseenBadge: false, hasPendingAmount: false });

    expect(result.current).toBe('none');
  });

  it('lets the unseen-tx badge take the slot from the pending row', async () => {
    const { result, rerender } = await renderSlot({
      showUnseenBadge: false,
      hasPendingAmount: true,
    });

    await act(() => {
      rerender({ showUnseenBadge: true, hasPendingAmount: true, unseenKey: 'tx-1' });
    });

    expect(result.current).toBe('unseen');
  });

  /** Unmounting the transient badge the instant it hides cuts its drop-out
   *  animation and swaps the pending row in with a hard edit. */
  it('holds the slot for the exit animation after the unseen badge hides', async () => {
    const { result, rerender } = await renderSlot({
      showUnseenBadge: true,
      hasPendingAmount: true,
      unseenKey: 'tx-1',
    });

    await act(() => {
      rerender({ showUnseenBadge: false, hasPendingAmount: true, unseenKey: 'tx-1' });
    });
    await act(() => {
      jest.advanceTimersByTime(AMOUNT_BADGE_ANIMATION.durationOut - 1);
    });

    expect(result.current).toBe('unseen');

    await act(() => {
      jest.advanceTimersByTime(2);
    });

    expect(result.current).toBe('pending');
  });

  /** The seen-state that drives the transient badge can stay stuck true (an
   *  unfocused screen never schedules its dismissal), which must not cost an
   *  unconfirmed deposit its slot forever. */
  it('takes the slot back once the hold window elapses, even if the badge never hides', async () => {
    const { result } = await renderSlot({
      showUnseenBadge: true,
      hasPendingAmount: true,
      unseenKey: 'tx-1',
      holdMs: 5_000,
    });

    await act(() => {
      jest.advanceTimersByTime(5_000);
    });

    expect(result.current).toBe('unseen');

    await act(() => {
      jest.advanceTimersByTime(AMOUNT_BADGE_ANIMATION.durationOut + 1);
    });

    expect(result.current).toBe('pending');
  });

  /** Once the hold has handed the slot over, the transient badge finishing is not a
   *  new event: re-arming the window there would unmount the pending row and replay
   *  its entry animation, blanking the amount for the length of both. */
  it('keeps the pending row when the unseen badge hides after the hold elapsed', async () => {
    const { result, rerender } = await renderSlot({
      showUnseenBadge: true,
      hasPendingAmount: true,
      unseenKey: 'tx-1',
      holdMs: 5_000,
    });

    await act(() => {
      jest.advanceTimersByTime(6_000);
    });
    expect(result.current).toBe('pending');

    await act(() => {
      rerender({
        showUnseenBadge: false,
        hasPendingAmount: true,
        unseenKey: 'tx-1',
        holdMs: 5_000,
      });
    });

    expect(result.current).toBe('pending');

    await act(() => {
      jest.advanceTimersByTime(AMOUNT_BADGE_ANIMATION.durationOut + 1);
    });

    expect(result.current).toBe('pending');
  });

  it('gives a newly arrived transaction a fresh hold window', async () => {
    const { result, rerender } = await renderSlot({
      showUnseenBadge: true,
      hasPendingAmount: true,
      unseenKey: 'tx-1',
      holdMs: 5_000,
    });

    await act(() => {
      jest.advanceTimersByTime(6_000);
    });
    expect(result.current).toBe('pending');

    await act(() => {
      rerender({
        showUnseenBadge: true,
        hasPendingAmount: true,
        unseenKey: 'tx-2',
        holdMs: 5_000,
      });
    });

    expect(result.current).toBe('unseen');
  });

  /** Nothing dismisses the pending row: it is the deposit's only signal until
   *  it confirms (blink-wip#937). */
  it('keeps the pending row indefinitely once it owns the slot', async () => {
    const { result } = await renderSlot({ showUnseenBadge: false, hasPendingAmount: true });

    await act(() => {
      jest.advanceTimersByTime(5 * 60_000);
    });

    expect(result.current).toBe('pending');
  });
});

import { useCountdown } from '@app/hooks/use-countdown';
import { act, renderHook } from '@testing-library/react-native';

describe('useCountdown', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('returns null remainingSeconds and isExpired false when expiresAt is null', async () => {
    const { result } = await renderHook(() => useCountdown(null));

    expect(result.current.remainingSeconds).toBeNull();
    expect(result.current.isExpired).toBe(false);
  });

  it('computes remaining seconds from expiresAt', async () => {
    const expiresAt = new Date(Date.now() + 30_000);
    const { result } = await renderHook(() => useCountdown(expiresAt));

    expect(result.current.remainingSeconds).toBe(30);
    expect(result.current.isExpired).toBe(false);
  });

  it('decrements every second', async () => {
    const expiresAt = new Date(Date.now() + 5_000);
    const { result } = await renderHook(() => useCountdown(expiresAt));

    expect(result.current.remainingSeconds).toBe(5);

    await act(() => {
      jest.advanceTimersByTime(1_000);
    });

    expect(result.current.remainingSeconds).toBe(4);

    await act(() => {
      jest.advanceTimersByTime(2_000);
    });

    expect(result.current.remainingSeconds).toBe(2);
  });

  it('sets remainingSeconds to 0 and isExpired to true when expired', async () => {
    const expiresAt = new Date(Date.now() + 2_000);
    const { result } = await renderHook(() => useCountdown(expiresAt));

    await act(() => {
      jest.advanceTimersByTime(3_000);
    });

    expect(result.current.remainingSeconds).toBe(0);
    expect(result.current.isExpired).toBe(true);
  });

  it('stops interval after expiration', async () => {
    const expiresAt = new Date(Date.now() + 1_000);
    const { result } = await renderHook(() => useCountdown(expiresAt));

    await act(() => {
      jest.advanceTimersByTime(2_000);
    });

    expect(result.current.remainingSeconds).toBe(0);

    await act(() => {
      jest.advanceTimersByTime(5_000);
    });

    expect(result.current.remainingSeconds).toBe(0);
  });

  it('resets when expiresAt changes to null', async () => {
    const expiresAt = new Date(Date.now() + 10_000);
    const { result, rerender } = await renderHook(
      ({ date }: { date: Date | null }) => useCountdown(date),
      { initialProps: { date: expiresAt as Date | null } },
    );

    expect(result.current.remainingSeconds).toBe(10);

    await rerender({ date: null });

    expect(result.current.remainingSeconds).toBeNull();
    expect(result.current.isExpired).toBe(false);
  });

  it('restarts countdown when expiresAt changes to a new date', async () => {
    const first = new Date(Date.now() + 5_000);
    const { result, rerender } = await renderHook(
      ({ date }: { date: Date | null }) => useCountdown(date),
      { initialProps: { date: first as Date | null } },
    );

    expect(result.current.remainingSeconds).toBe(5);

    const second = new Date(Date.now() + 20_000);
    await rerender({ date: second });

    expect(result.current.remainingSeconds).toBe(20);
  });

  it('immediately sets 0 when expiresAt is in the past', async () => {
    const expiresAt = new Date(Date.now() - 5_000);
    const { result } = await renderHook(() => useCountdown(expiresAt));

    expect(result.current.remainingSeconds).toBe(0);
    expect(result.current.isExpired).toBe(true);
  });

  it('cleans up interval on unmount', async () => {
    const expiresAt = new Date(Date.now() + 10_000);
    const { unmount } = await renderHook(() => useCountdown(expiresAt));

    await unmount();

    // no act needed — just confirming no timers throw after unmount
    jest.advanceTimersByTime(5_000);
  });
});

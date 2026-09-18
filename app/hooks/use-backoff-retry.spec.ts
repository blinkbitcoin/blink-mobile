import { useBackoffRetry } from '@app/hooks/use-backoff-retry';
import { act, renderHook } from '@testing-library/react-native';

const DELAYS = [1000, 3000, 9000] as const;

describe('useBackoffRetry', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('schedules the retry callback after the first delay', async () => {
    const retry = jest.fn();
    const { result } = await renderHook(() => useBackoffRetry(DELAYS));

    await act(() => {
      result.current.schedule(retry);
    });

    expect(retry).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(999);
    });
    expect(retry).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('walks the delay sequence on successive schedule calls', async () => {
    const retry = jest.fn();
    const { result } = await renderHook(() => useBackoffRetry(DELAYS));

    await act(() => {
      result.current.schedule(retry);
    });
    await act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(retry).toHaveBeenCalledTimes(1);

    await act(() => {
      result.current.schedule(retry);
    });
    await act(() => {
      jest.advanceTimersByTime(2999);
    });
    expect(retry).toHaveBeenCalledTimes(1);
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(retry).toHaveBeenCalledTimes(2);

    await act(() => {
      result.current.schedule(retry);
    });
    await act(() => {
      jest.advanceTimersByTime(9000);
    });
    expect(retry).toHaveBeenCalledTimes(3);
  });

  it('reports whether each retry was scheduled', async () => {
    const { result } = await renderHook(() => useBackoffRetry([1000]));
    const scheduled: boolean[] = [];

    await act(() => {
      scheduled.push(result.current.schedule(jest.fn()));
    });
    await act(() => {
      jest.advanceTimersByTime(1000);
    });
    await act(() => {
      scheduled.push(result.current.schedule(jest.fn()));
    });

    expect(scheduled).toEqual([true, false]);
  });

  it('becomes a no-op after the delay sequence is exhausted', async () => {
    const retry = jest.fn();
    const { result } = await renderHook(() => useBackoffRetry(DELAYS));

    for (const delay of DELAYS) {
      await act(() => {
        result.current.schedule(retry);
      });
      await act(() => {
        jest.advanceTimersByTime(delay);
      });
    }
    expect(retry).toHaveBeenCalledTimes(DELAYS.length);

    await act(() => {
      result.current.schedule(retry);
    });
    await act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(retry).toHaveBeenCalledTimes(DELAYS.length);
  });

  it('schedule replaces a pending timer with the next delay', async () => {
    const retry = jest.fn();
    const { result } = await renderHook(() => useBackoffRetry(DELAYS));

    await act(() => {
      result.current.schedule(retry);
    });
    // Re-schedule before the first timer fires; only the last scheduled timer
    // should fire, with the SECOND delay (counter advanced).
    await act(() => {
      result.current.schedule(retry);
    });

    await act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(retry).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('reset rewinds the counter and cancels any pending timer', async () => {
    const retry = jest.fn();
    const { result } = await renderHook(() => useBackoffRetry(DELAYS));

    await act(() => {
      result.current.schedule(retry);
    });
    await act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(retry).toHaveBeenCalledTimes(1);

    await act(() => {
      result.current.schedule(retry);
    });
    await act(() => {
      result.current.reset();
    });
    await act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(retry).toHaveBeenCalledTimes(1);

    // After reset the counter is 0 again — next schedule uses the first delay.
    await act(() => {
      result.current.schedule(retry);
    });
    await act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it('cancels any pending timer on unmount', async () => {
    const retry = jest.fn();
    const { result, unmount } = await renderHook(() => useBackoffRetry(DELAYS));

    await act(() => {
      result.current.schedule(retry);
    });

    await unmount();

    await act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(retry).not.toHaveBeenCalled();
  });

  it('does nothing when the delays array is empty', async () => {
    const retry = jest.fn();
    const { result } = await renderHook(() => useBackoffRetry([]));

    await act(() => {
      result.current.schedule(retry);
    });
    await act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(retry).not.toHaveBeenCalled();
  });
});

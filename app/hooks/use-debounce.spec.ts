import { useDebouncedEffect } from '@app/hooks/use-debounce';
import { act, renderHook } from '@testing-library/react-native';

describe('useDebouncedEffect', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('should call callback after delay on trailing edge', async () => {
    const callback = jest.fn();

    await renderHook(() => useDebouncedEffect(callback, 500, []));

    expect(callback).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('should call callback immediately when delay is zero', async () => {
    const callback = jest.fn();

    await renderHook(() => useDebouncedEffect(callback, 0, []));

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('should not call callback when enabled is false', async () => {
    const callback = jest.fn();

    await renderHook(() => useDebouncedEffect(callback, 500, [], { enabled: false }));

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).not.toHaveBeenCalled();
  });

  it('should call callback immediately with leading option', async () => {
    const callback = jest.fn();

    await renderHook(() => useDebouncedEffect(callback, 500, [], { leading: true }));

    expect(callback).toHaveBeenCalledTimes(1);

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('should not call callback on trailing edge when trailing is false', async () => {
    const callback = jest.fn();

    await renderHook(() => useDebouncedEffect(callback, 500, [], { trailing: false }));

    expect(callback).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).not.toHaveBeenCalled();
  });

  it('should reset debounce when dependencies change', async () => {
    const callback = jest.fn();
    const { rerender } = await renderHook(
      ({ dep }: { dep: number }) => useDebouncedEffect(callback, 500, [dep]),
      {
        initialProps: { dep: 1 },
      },
    );

    await act(() => {
      jest.advanceTimersByTime(250);
    });

    expect(callback).not.toHaveBeenCalled();

    await rerender({ dep: 2 });

    await act(() => {
      jest.advanceTimersByTime(250);
    });

    expect(callback).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(250);
    });

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('should cancel pending callback when cancel is called', async () => {
    const callback = jest.fn();
    const { result } = await renderHook(() => useDebouncedEffect(callback, 500, []));

    await act(() => {
      jest.advanceTimersByTime(250);
    });

    expect(callback).not.toHaveBeenCalled();

    await act(() => {
      result.current.cancel();
    });

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).not.toHaveBeenCalled();
  });

  it('should immediately execute pending callback when flush is called', async () => {
    const callback = jest.fn();
    const { result } = await renderHook(() => useDebouncedEffect(callback, 500, []));

    await act(() => {
      jest.advanceTimersByTime(250);
    });

    expect(callback).not.toHaveBeenCalled();

    await act(() => {
      result.current.flush();
    });

    expect(callback).toHaveBeenCalledTimes(1);

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('should return true from isPending when callback is pending', async () => {
    const callback = jest.fn();
    const { result } = await renderHook(() => useDebouncedEffect(callback, 500, []));

    expect(result.current.isPending()).toBe(true);

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(result.current.isPending()).toBe(false);
  });

  it('should clear timeout when component unmounts', async () => {
    const callback = jest.fn();
    const { unmount } = await renderHook(() => useDebouncedEffect(callback, 500, []));

    await act(() => {
      jest.advanceTimersByTime(250);
    });

    await unmount();

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).not.toHaveBeenCalled();
  });

  it('should clear timeout when enabled changes to false', async () => {
    const callback = jest.fn();
    const { rerender } = await renderHook(
      ({ enabled }: { enabled: boolean }) => useDebouncedEffect(callback, 500, [], { enabled }),
      { initialProps: { enabled: true } },
    );

    await act(() => {
      jest.advanceTimersByTime(250);
    });

    await rerender({ enabled: false });

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).not.toHaveBeenCalled();
  });

  it('should only call leading once until trailing executes', async () => {
    const callback = jest.fn();
    const { rerender } = await renderHook(
      ({ dep }: { dep: number }) => useDebouncedEffect(callback, 500, [dep], { leading: true }),
      { initialProps: { dep: 1 } },
    );

    expect(callback).toHaveBeenCalledTimes(1);

    await rerender({ dep: 2 });

    expect(callback).toHaveBeenCalledTimes(1);

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(callback).toHaveBeenCalledTimes(2);

    await rerender({ dep: 3 });

    expect(callback).toHaveBeenCalledTimes(3);
  });

  it('should use latest callback reference on execution', async () => {
    let counter = 0;
    const callback = jest.fn(() => {
      counter += 1;
    });
    const { rerender } = await renderHook(
      ({ cb }: { cb: () => void }) => useDebouncedEffect(cb, 500, []),
      {
        initialProps: { cb: callback },
      },
    );

    counter = 10;

    const newCallback = jest.fn(() => {
      counter += 1;
    });
    await rerender({ cb: newCallback });

    await act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(newCallback).toHaveBeenCalledTimes(1);
    expect(counter).toBe(11);
  });
  it('cancel is a no-op when nothing is pending', async () => {
    const callback = jest.fn();

    const { result } = await renderHook(() =>
      useDebouncedEffect(callback, 500, [], { trailing: false }),
    );

    expect(result.current.isPending()).toBe(false);
    await act(() => {
      result.current.cancel();
      jest.advanceTimersByTime(500);
    });

    expect(callback).not.toHaveBeenCalled();
    expect(result.current.isPending()).toBe(false);
  });

  it('flush does not invoke the callback when nothing is pending', async () => {
    const callback = jest.fn();

    const { result } = await renderHook(() => useDebouncedEffect(callback, 500, []));

    await act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(callback).toHaveBeenCalledTimes(1);

    await act(() => {
      result.current.flush();
    });

    expect(callback).toHaveBeenCalledTimes(1);
  });
});

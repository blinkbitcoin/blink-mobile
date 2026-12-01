import { useInFlightGuard } from '@app/hooks/use-in-flight-guard';
import { act, renderHook } from '@testing-library/react-native';

describe('useInFlightGuard', () => {
  it("resolves to the operation's result on first call", async () => {
    const { result } = await renderHook(() => useInFlightGuard());

    let value: string | undefined;
    await act(async () => {
      value = await result.current.run(async () => 'first');
    });

    expect(value).toBe('first');
  });

  it('returns undefined and never invokes the operation when a previous run is still in flight', async () => {
    const { result } = await renderHook(() => useInFlightGuard());

    let resolveFirst: (() => void) | undefined;
    const firstOp = jest.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFirst = () => resolve('first');
        }),
    );
    const secondOp = jest.fn(async () => 'second');

    let firstPromise: Promise<string | undefined> | undefined;
    await act(() => {
      firstPromise = result.current.run(firstOp);
    });

    let secondResult: string | undefined = 'sentinel';
    await act(async () => {
      secondResult = await result.current.run(secondOp);
    });

    expect(secondResult).toBeUndefined();
    expect(secondOp).not.toHaveBeenCalled();
    expect(firstOp).toHaveBeenCalledTimes(1);

    await act(async () => {
      expect(resolveFirst).toBeDefined();
      resolveFirst?.();
      await firstPromise;
    });
  });

  it('flips isRunning() during the operation and resets it after resolution', async () => {
    const { result } = await renderHook(() => useInFlightGuard());

    let resolveOp: (() => void) | undefined;
    const op = () =>
      new Promise<void>((resolve) => {
        resolveOp = resolve;
      });

    expect(result.current.isRunning()).toBe(false);

    let runPromise: Promise<unknown> | undefined;
    await act(() => {
      runPromise = result.current.run(op);
    });

    expect(result.current.isRunning()).toBe(true);

    await act(async () => {
      expect(resolveOp).toBeDefined();
      resolveOp?.();
      await runPromise;
    });

    expect(result.current.isRunning()).toBe(false);
  });

  it('releases the guard on rejection so a follow-up run() can proceed', async () => {
    const { result } = await renderHook(() => useInFlightGuard());

    await act(async () => {
      await expect(
        result.current.run(async () => {
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
    });

    expect(result.current.isRunning()).toBe(false);

    const op = jest.fn(async () => 'after');
    let value: string | undefined;
    await act(async () => {
      value = await result.current.run(op);
    });

    expect(value).toBe('after');
    expect(op).toHaveBeenCalledTimes(1);
  });

  it('isolates the guard per hook instance (separate hooks do not share state)', async () => {
    const first = await renderHook(() => useInFlightGuard());
    const second = await renderHook(() => useInFlightGuard());

    let resolveA: (() => void) | undefined;
    const opA = () =>
      new Promise<string>((resolve) => {
        resolveA = () => resolve('A');
      });

    let aPromise: Promise<string | undefined> | undefined;
    await act(() => {
      aPromise = first.result.current.run(opA);
    });

    expect(first.result.current.isRunning()).toBe(true);
    expect(second.result.current.isRunning()).toBe(false);

    let bResult: string | undefined;
    await act(async () => {
      bResult = await second.result.current.run(async () => 'B');
    });

    expect(bResult).toBe('B');
    expect(first.result.current.isRunning()).toBe(true);

    await act(async () => {
      expect(resolveA).toBeDefined();
      resolveA?.();
      await aPromise;
    });

    expect(first.result.current.isRunning()).toBe(false);
  });
});

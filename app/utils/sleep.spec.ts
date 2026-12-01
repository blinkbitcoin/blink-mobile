import { sleep } from '@app/utils/sleep';

describe('sleep', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('resolves with undefined only after the given number of milliseconds', async () => {
    const onResolved = jest.fn();
    const promise = sleep(500).then(onResolved);

    await jest.advanceTimersByTimeAsync(499);
    expect(onResolved).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    await promise;
    expect(onResolved).toHaveBeenCalledTimes(1);
    expect(onResolved).toHaveBeenCalledWith(undefined);
  });

  it('resolves on the next timer tick for zero milliseconds', async () => {
    const onResolved = jest.fn();
    sleep(0).then(onResolved);

    await Promise.resolve();
    expect(onResolved).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(0);
    expect(onResolved).toHaveBeenCalledTimes(1);
  });
});

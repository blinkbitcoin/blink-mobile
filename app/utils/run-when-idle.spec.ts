import { runWhenIdle } from '@app/utils/run-when-idle';

type IdleGlobals = {
  requestIdleCallback?: unknown;
  cancelIdleCallback?: unknown;
};

const idleGlobals = globalThis as IdleGlobals;

describe('runWhenIdle', () => {
  const originalRequest = idleGlobals.requestIdleCallback;
  const originalCancel = idleGlobals.cancelIdleCallback;

  afterEach(() => {
    idleGlobals.requestIdleCallback = originalRequest;
    idleGlobals.cancelIdleCallback = originalCancel;
    jest.useRealTimers();
  });

  describe('when requestIdleCallback is available', () => {
    let mockRequest: jest.Mock;
    let mockCancel: jest.Mock;

    beforeEach(() => {
      mockRequest = jest.fn(() => 42);
      mockCancel = jest.fn();
      idleGlobals.requestIdleCallback = mockRequest;
      idleGlobals.cancelIdleCallback = mockCancel;
    });

    it('schedules the task through requestIdleCallback instead of running it now', () => {
      const task = jest.fn();

      runWhenIdle(task);

      expect(task).not.toHaveBeenCalled();
      expect(mockRequest).toHaveBeenCalledTimes(1);

      const idleCallback = mockRequest.mock.calls[0][0] as (deadline: unknown) => void;
      idleCallback({ didTimeout: false, timeRemaining: () => 10 });

      expect(task).toHaveBeenCalledTimes(1);
      // the deadline is not forwarded to the task
      expect(task).toHaveBeenCalledWith();
    });

    it('cancels the pending idle callback with the handle it was given', () => {
      const handle = runWhenIdle(jest.fn());

      handle.cancel();

      expect(mockCancel).toHaveBeenCalledWith(42);
    });
  });

  describe('when requestIdleCallback is missing', () => {
    beforeEach(() => {
      idleGlobals.requestIdleCallback = undefined;
      jest.useFakeTimers();
    });

    it('runs the task on the next macrotask, not synchronously', () => {
      const task = jest.fn();

      runWhenIdle(task);

      expect(task).not.toHaveBeenCalled();
      jest.advanceTimersByTime(0);
      expect(task).toHaveBeenCalledTimes(1);
    });

    it('does not run the task once cancelled', () => {
      const task = jest.fn();

      const handle = runWhenIdle(task);
      handle.cancel();
      jest.runAllTimers();

      expect(task).not.toHaveBeenCalled();
    });
  });
});

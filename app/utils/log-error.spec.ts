import { logError } from '@app/utils/log-error';

const mockLog = jest.fn();
const mockRecordError = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: (...args: string[]) => mockLog(...args),
    recordError: (...args: unknown[]) => mockRecordError(...args),
  })),
);

const loadFreshLogErrorModule = () => {
  let mod: typeof import('@app/utils/log-error') | undefined;
  jest.isolateModules(() => {
    // oxlint-disable-next-line typescript/no-require-imports -- a fresh module instance (reset module-level state) needs require inside isolateModules
    mod = require('@app/utils/log-error');
  });
  if (!mod) throw new Error('@app/utils/log-error failed to load');
  return mod;
};

describe('logError', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('forwards an Error to crashlytics with the scope prefixed in the message', () => {
    logError({ scope: 'remote-config', error: new Error('bad json') });

    expect(mockRecordError).toHaveBeenCalledTimes(1);
    const recorded = mockRecordError.mock.calls[0][0] as Error;
    expect(recorded).toBeInstanceOf(Error);
    expect(recorded.message).toBe('[remote-config] bad json');
  });

  it('wraps a string error in an Error before forwarding', () => {
    logError({ scope: 'compliance', error: 'ipapi unreachable' });

    const recorded = mockRecordError.mock.calls[0][0] as Error;
    expect(recorded).toBeInstanceOf(Error);
    expect(recorded.message).toBe('[compliance] ipapi unreachable');
  });

  it('downgrades connectivity-class errors to a breadcrumb', () => {
    logError({ scope: 'compliance', error: 'ipapi timeout' });

    expect(mockRecordError).not.toHaveBeenCalled();
    expect(mockLog).toHaveBeenCalledWith('[transient] [compliance] ipapi timeout');
  });

  it('forwards dedupKey so repeated failures record only once per session', () => {
    const fresh = loadFreshLogErrorModule();

    fresh.logError({
      scope: 'remote-config',
      error: new Error('fetch exploded'),
      dedupKey: 'remote-config-fetch',
    });
    fresh.logError({
      scope: 'remote-config',
      error: new Error('fetch exploded again'),
      dedupKey: 'remote-config-fetch',
    });

    expect(mockRecordError).toHaveBeenCalledTimes(1);
    expect((mockRecordError.mock.calls[0][0] as Error).message).toBe(
      '[remote-config] fetch exploded',
    );
  });

  it('downgrades caller-declared expected states to a breadcrumb', () => {
    logError({ scope: 'backup', error: new Error('user declined'), expected: true });

    expect(mockRecordError).not.toHaveBeenCalled();
    expect(mockLog).toHaveBeenCalledWith('[expected] [backup] user declined');
  });

  it('wraps a non-string non-Error value via JSON.stringify', () => {
    logError({ scope: 'config', error: { code: 42 } });

    const recorded = mockRecordError.mock.calls[0][0] as Error;
    expect(recorded.message).toBe('[config] {"code":42}');
  });
});

describe('logError console output', () => {
  const globals = globalThis as { __DEV__?: boolean };
  const originalDev = globals.__DEV__;
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    globals.__DEV__ = originalDev;
    consoleErrorSpy.mockRestore();
  });

  it('prints the scope, the original error and the context in development', () => {
    globals.__DEV__ = true;
    const error = new Error('boom');

    logError({ scope: 'sync', error, context: { attempt: 2 } });

    expect(consoleErrorSpy).toHaveBeenCalledWith('[sync]', error, { attempt: 2 });
  });

  it('prints an empty string in place of a missing context in development', () => {
    globals.__DEV__ = true;

    logError({ scope: 'sync', error: 'plain failure' });

    expect(consoleErrorSpy).toHaveBeenCalledWith('[sync]', 'plain failure', '');
  });

  it('prints nothing outside development but still records the error', () => {
    globals.__DEV__ = false;

    logError({ scope: 'sync', error: new Error('quiet'), context: { attempt: 1 } });

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect((mockRecordError.mock.calls[0][0] as Error).message).toBe('[sync] quiet');
  });
});

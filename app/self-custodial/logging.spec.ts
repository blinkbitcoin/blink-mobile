import { createSdkLogListener, logSdkEvent, SdkLogLevel } from '@app/self-custodial/logging';

const mockLog = jest.fn();
const mockRecordError = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: (...args: string[]) => mockLog(...args),
    recordError: (...args: Error[]) => mockRecordError(...args),
  })),
);

// The recordError dedup Set lives in @app/utils/error-reporting; reload the module
// graph to reset it between dedup-sensitive tests (same pattern as is-online.spec.ts).
const spyOnConsole = () => ({
  debug: jest.spyOn(console, 'debug').mockImplementation(),
  warn: jest.spyOn(console, 'warn').mockImplementation(),
  error: jest.spyOn(console, 'error').mockImplementation(),
});

let consoleSpy: ReturnType<typeof spyOnConsole>;

const loadFreshLoggingModule = () => {
  let mod: typeof import('@app/self-custodial/logging') | undefined;
  jest.isolateModules(() => {
    // oxlint-disable-next-line typescript/no-require-imports -- a fresh module instance (reset dedup state) needs require inside isolateModules
    mod = require('@app/self-custodial/logging');
  });
  if (!mod) throw new Error('logging module failed to load');
  return mod;
};

describe('logSdkEvent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    consoleSpy = spyOnConsole();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs debug to console only', () => {
    logSdkEvent(SdkLogLevel.Debug, 'debug message');

    expect(consoleSpy.debug).toHaveBeenCalledWith('[SparkSDK] debug message');
    expect(mockLog).not.toHaveBeenCalled();
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it('logs info to console and crashlytics', () => {
    logSdkEvent(SdkLogLevel.Info, 'info message');

    expect(consoleSpy.debug).toHaveBeenCalledWith('[SparkSDK] info message');
    expect(mockLog).toHaveBeenCalledWith('[SparkSDK] info message');
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it('logs warn to console and crashlytics', () => {
    logSdkEvent(SdkLogLevel.Warn, 'warn message');

    expect(consoleSpy.warn).toHaveBeenCalledWith('[SparkSDK] warn message');
    expect(mockLog).toHaveBeenCalledWith('[SparkSDK] warn message');
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it('logs error to console and crashlytics recordError', () => {
    const fresh = loadFreshLoggingModule();
    fresh.logSdkEvent(SdkLogLevel.Error, 'error message');

    expect(consoleSpy.error).toHaveBeenCalledWith('[SparkSDK] error message');
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({ message: '[SparkSDK] error message' }),
    );
    expect(mockLog).toHaveBeenCalledWith('[defect] [SparkSDK] error message');
  });

  it('downgrades connectivity-class error lines to breadcrumbs', () => {
    const fresh = loadFreshLoggingModule();
    fresh.logSdkEvent(
      SdkLogLevel.Error,
      'Failed to subscribe to server events: Status { code: Unavailable, message: "dns error" }',
    );

    expect(mockRecordError).not.toHaveBeenCalled();
    expect(mockLog).toHaveBeenCalledWith(expect.stringContaining('[transient]'));
  });

  it('records a repeated defect line only once per session', () => {
    const fresh = loadFreshLoggingModule();
    fresh.logSdkEvent(SdkLogLevel.Error, 'state corrupted');
    fresh.logSdkEvent(SdkLogLevel.Error, 'state corrupted');

    expect(mockRecordError).toHaveBeenCalledTimes(1);
  });

  it('dedups defect lines that differ only by digits (retry counters, ports)', () => {
    const fresh = loadFreshLoggingModule();
    fresh.logSdkEvent(SdkLogLevel.Error, 'claim failed for leaf 12 (attempt 1)');
    fresh.logSdkEvent(SdkLogLevel.Error, 'claim failed for leaf 98 (attempt 2)');

    expect(mockRecordError).toHaveBeenCalledTimes(1);
  });
});

describe('createSdkLogListener', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    consoleSpy = spyOnConsole();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates a log listener that routes to logSdkEvent', () => {
    const listener = createSdkLogListener();

    listener.log({ level: 'INFO', line: 'sdk initialized' });

    expect(consoleSpy.debug).toHaveBeenCalledWith('[SparkSDK] sdk initialized');
    expect(mockLog).toHaveBeenCalledWith('[SparkSDK] sdk initialized');
  });

  it('maps unknown level to info', () => {
    const listener = createSdkLogListener();

    listener.log({ level: 'UNKNOWN', line: 'bad level' });

    expect(consoleSpy.debug).toHaveBeenCalledWith('[SparkSDK] bad level');
    expect(mockLog).toHaveBeenCalledWith('[SparkSDK] bad level');
  });

  it("suppresses 'Received empty event' log lines", () => {
    const listener = createSdkLogListener();

    listener.log({ level: 'WARN', line: 'Received empty event from relay' });

    expect(consoleSpy.debug).not.toHaveBeenCalled();
    expect(consoleSpy.warn).not.toHaveBeenCalled();
    expect(mockLog).not.toHaveBeenCalled();
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it('forwards other warnings normally', () => {
    const listener = createSdkLogListener();

    listener.log({ level: 'WARN', line: 'something happened' });

    expect(consoleSpy.warn).toHaveBeenCalledWith('[SparkSDK] something happened');
    expect(mockLog).toHaveBeenCalledWith('[SparkSDK] something happened');
  });
});

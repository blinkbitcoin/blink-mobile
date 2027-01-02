import {
  getOnlineState,
  getServiceStatus,
  isDegradedStatus,
  isOnlineStatus,
  OnlineState,
  STATUS_TIMEOUT_MS,
} from '@app/self-custodial/providers/is-online';
import { ServiceStatus } from '@breeztech/breez-sdk-spark-react-native';

const mockGetSparkStatus = jest.fn();
const mockRecordError = jest.fn();
const mockLog = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    __esModule: true,
    default: () => ({ recordError: mockRecordError, log: mockLog }),
  }),
);

jest.mock('@app/self-custodial/bridge', () => ({
  getSparkStatus: (signal?: AbortSignal) => mockGetSparkStatus(signal),
}));

const loadFreshIsOnlineModule = () => {
  let mod: typeof import('@app/self-custodial/providers/is-online') | undefined;
  jest.isolateModules(() => {
    // oxlint-disable-next-line typescript/no-require-imports -- a fresh module instance (reset once-per-session state) needs require inside isolateModules
    mod = require('@app/self-custodial/providers/is-online');
  });
  if (!mod) throw new Error('is-online module failed to load');
  return mod;
};

describe('STATUS_TIMEOUT_MS', () => {
  it('exposes the shared spark-status timeout for callers that share the budget', () => {
    expect(STATUS_TIMEOUT_MS).toBe(5000);
  });
});

describe('getServiceStatus', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const ALL_STATUSES: readonly { label: string; status: ServiceStatus }[] = [
    { label: 'Operational', status: ServiceStatus.Operational },
    { label: 'Degraded', status: ServiceStatus.Degraded },
    { label: 'Partial', status: ServiceStatus.Partial },
    { label: 'Unknown', status: ServiceStatus.Unknown },
    { label: 'Major', status: ServiceStatus.Major },
  ];

  ALL_STATUSES.forEach(({ label, status }) => {
    it(`returns ${label} when the SDK reports it`, async () => {
      mockGetSparkStatus.mockResolvedValue({ status, lastUpdated: BigInt(0) });

      expect(await getServiceStatus()).toBe(status);
    });
  });

  it('falls back to Major when getSparkStatus throws (device offline / API down)', async () => {
    mockGetSparkStatus.mockRejectedValue(new Error('network down'));

    expect(await getServiceStatus()).toBe(ServiceStatus.Major);
  });

  it('forwards an AbortSignal to getSparkStatus', async () => {
    mockGetSparkStatus.mockResolvedValue({
      status: ServiceStatus.Operational,
      lastUpdated: BigInt(0),
    });

    await getServiceStatus();

    const signal = mockGetSparkStatus.mock.calls[0][0];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal.aborted).toBe(false);
  });

  it('aborts and returns Major when the SDK call hangs past the timeout', async () => {
    jest.useFakeTimers();
    mockGetSparkStatus.mockImplementation(
      (signal: AbortSignal) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    const promise = getServiceStatus();
    jest.runAllTimers();
    const result = await promise;

    expect(result).toBe(ServiceStatus.Major);
    jest.useRealTimers();
  });
});

describe('isOnlineStatus', () => {
  it('returns true for Operational', () => {
    expect(isOnlineStatus(ServiceStatus.Operational)).toBe(true);
  });

  it('returns true for Degraded (payments still possible)', () => {
    expect(isOnlineStatus(ServiceStatus.Degraded)).toBe(true);
  });

  const OFFLINE_STATUSES: readonly { label: string; status: ServiceStatus }[] = [
    { label: 'Partial', status: ServiceStatus.Partial },
    { label: 'Unknown', status: ServiceStatus.Unknown },
    { label: 'Major', status: ServiceStatus.Major },
  ];

  OFFLINE_STATUSES.forEach(({ label, status }) => {
    it(`returns false for ${label}`, () => {
      expect(isOnlineStatus(status)).toBe(false);
    });
  });
});

describe('getOnlineState (3-state)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns 'online' when Spark status is Operational", async () => {
    mockGetSparkStatus.mockResolvedValue({
      status: ServiceStatus.Operational,
      lastUpdated: BigInt(0),
    });

    expect(await getOnlineState()).toBe('online');
  });

  it("returns 'online' when Spark status is Degraded", async () => {
    mockGetSparkStatus.mockResolvedValue({
      status: ServiceStatus.Degraded,
      lastUpdated: BigInt(0),
    });

    expect(await getOnlineState()).toBe('online');
  });

  it("returns 'offline' for Partial / Unknown / Major statuses", async () => {
    for (const status of [ServiceStatus.Partial, ServiceStatus.Unknown, ServiceStatus.Major]) {
      mockGetSparkStatus.mockResolvedValue({ status, lastUpdated: BigInt(0) });
      expect(await getOnlineState()).toBe('offline');
    }
  });

  it("returns 'unknown' when getSparkStatus throws (caller can preserve previous status)", async () => {
    mockGetSparkStatus.mockRejectedValue(new Error('auth failed'));

    expect(await getOnlineState()).toBe('unknown');
  });

  it('forwards an AbortSignal to getSparkStatus', async () => {
    mockGetSparkStatus.mockResolvedValue({
      status: ServiceStatus.Operational,
      lastUpdated: BigInt(0),
    });

    await getOnlineState();

    const signal = mockGetSparkStatus.mock.calls[0][0];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal.aborted).toBe(false);
  });

  it("aborts and returns 'unknown' when the SDK call hangs past the timeout", async () => {
    jest.useFakeTimers();
    mockGetSparkStatus.mockImplementation(
      (signal: AbortSignal) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    const promise = getOnlineState();
    jest.runAllTimers();
    const result = await promise;

    expect(result).toBe('unknown');
    jest.useRealTimers();
  });
});

describe('crashlytics reporting on Spark status failures', () => {
  beforeEach(() => {
    mockRecordError.mockClear();
    mockLog.mockClear();
  });

  it('downgrades connectivity failures to breadcrumbs when getServiceStatus catches the SDK error', async () => {
    const fresh = loadFreshIsOnlineModule();
    mockGetSparkStatus.mockRejectedValue(new Error('network down'));

    await fresh.getServiceStatus();
    await fresh.getServiceStatus();

    expect(mockRecordError).not.toHaveBeenCalled();
    expect(mockLog).toHaveBeenCalledWith('[transient] network down');
  });

  it('records to crashlytics once per session when getOnlineState catches the SDK error', async () => {
    const fresh = loadFreshIsOnlineModule();
    mockGetSparkStatus.mockRejectedValue(new Error('auth failed'));

    await fresh.getOnlineState();
    await fresh.getOnlineState();

    expect(mockRecordError).toHaveBeenCalledTimes(1);
    expect(mockRecordError.mock.calls[0][0].message).toBe('auth failed');
  });

  it('does not record the failure when the SDK eventually returns a status', async () => {
    const fresh = loadFreshIsOnlineModule();
    mockGetSparkStatus.mockResolvedValue({
      status: ServiceStatus.Operational,
      lastUpdated: BigInt(0),
    });

    await fresh.getServiceStatus();
    await fresh.getOnlineState();

    expect(mockRecordError).not.toHaveBeenCalled();
  });
});

describe('isDegradedStatus', () => {
  it('returns true only for Degraded', () => {
    expect(isDegradedStatus(ServiceStatus.Degraded)).toBe(true);
    for (const status of [
      ServiceStatus.Operational,
      ServiceStatus.Partial,
      ServiceStatus.Unknown,
      ServiceStatus.Major,
    ]) {
      expect(isDegradedStatus(status)).toBe(false);
    }
  });
});

describe('OnlineState', () => {
  it('exposes the three connectivity states', () => {
    expect(OnlineState).toEqual({
      Online: 'online',
      Offline: 'offline',
      Unknown: 'unknown',
    });
  });
});

describe('non-Error rejections from the Spark status call', () => {
  beforeEach(() => {
    mockRecordError.mockClear();
    mockLog.mockClear();
  });

  it('wraps a thrown non-Error value in an Error whose message reads as a transient fetch failure', async () => {
    const fresh = loadFreshIsOnlineModule();
    mockGetSparkStatus.mockRejectedValue('auth rejected');

    expect(await fresh.getOnlineState()).toBe('unknown');

    // The wrapped message contains "fetch failed", so it is logged as a breadcrumb
    // rather than recorded as a non-fatal.
    expect(mockRecordError).not.toHaveBeenCalled();
    expect(mockLog).toHaveBeenCalledWith('[transient] Spark status fetch failed: auth rejected');
  });
});

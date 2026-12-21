import type * as AnalyticsIdentity from '@app/self-custodial/analytics-identity';
import type * as ErrorReporting from '@app/utils/error-reporting';
import { it } from '@jest/globals';

/** Firebase's setters are asynchronous; each mock answers with a promise, and a test can
 *  hold one back to see what the module does while it is outstanding. */
const resolved = (..._args: unknown[]): Promise<void> => Promise.resolve();
const mockSetUserId = jest.fn(resolved);
const mockSetUserProperty = jest.fn(resolved);
const mockSetUserProperties = jest.fn(resolved);
const mockSetAnalyticsCollectionEnabled = jest.fn(resolved);
const mockResetAnalyticsData = jest.fn(resolved);
const mockRecordError = jest.fn();
const mockCrashLog = jest.fn();
let mockCrashCollectionEnabled = true;
/** With the RNFB patch the switch reaches the native SDK at once, as this models. */
const switchCrashCollection = (enabled: boolean): Promise<null> => {
  mockCrashCollectionEnabled = enabled;
  return Promise.resolve(null);
};
const mockSetCrashlyticsCollectionEnabled = jest.fn(switchCrashCollection);
const mockDeleteUnsentReports = jest.fn(resolved);
/** Whether this launch's startup found reports held on the device. */
const nothingHeld = (): Promise<boolean> => Promise.resolve(false);
const mockCheckForUnsentReports = jest.fn(nothingHeld);

jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', () => ({
    setUserId: (...args: unknown[]) => mockSetUserId(...args),
    setUserProperty: (...args: unknown[]) => mockSetUserProperty(...args),
    setUserProperties: (...args: unknown[]) => mockSetUserProperties(...args),
    setAnalyticsCollectionEnabled: (...args: unknown[]) =>
      mockSetAnalyticsCollectionEnabled(...args),
    resetAnalyticsData: (...args: unknown[]) => mockResetAnalyticsData(...args),
  })),
);

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: unknown[]) => mockRecordError(...args),
    log: (...args: unknown[]) => mockCrashLog(...args),
    get isCrashlyticsCollectionEnabled() {
      return mockCrashCollectionEnabled;
    },
    setCrashlyticsCollectionEnabled: (enabled: boolean) =>
      mockSetCrashlyticsCollectionEnabled(enabled),
    checkForUnsentReports: () => mockCheckForUnsentReports(),
    deleteUnsentReports: () => mockDeleteUnsentReports(),
  })),
);

const mockStore = new Map<string, string>();
const mockStoreRead = { fails: false };
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((key: string) =>
    mockStoreRead.fails
      ? Promise.reject(new Error('storage unavailable'))
      : Promise.resolve(mockStore.get(key) ?? null),
  ),
  setItem: jest.fn((key: string, value: string) => {
    mockStore.set(key, value);
    return Promise.resolve();
  }),
}));

let mockInstanceId: () => Promise<string> = () => Promise.resolve('install-uuid');
jest.mock('@app/self-custodial/telemetry-instance-id', () => ({
  getTelemetryInstanceId: () => mockInstanceId(),
}));

const SIDE_KEY = 'analyticsIdentitySide';
const CUSTODIAL = { userId: 'me-1', hasUsername: true, accountLevel: 'TWO' };

/** The module keeps its state across calls, as it does across a session; each test
 *  starts a fresh process. */
const freshModule = (): typeof AnalyticsIdentity => {
  let mod: typeof AnalyticsIdentity | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual<typeof AnalyticsIdentity>('@app/self-custodial/analytics-identity');
  });
  if (!mod) throw new Error('module did not load');
  return mod;
};

/** The identity owner and the error-reporting gate it drives, from one fresh process. */
const freshModules = (): {
  id: typeof AnalyticsIdentity;
  reporting: typeof ErrorReporting;
} => {
  let id: typeof AnalyticsIdentity | undefined;
  let reporting: typeof ErrorReporting | undefined;
  jest.isolateModules(() => {
    id = jest.requireActual<typeof AnalyticsIdentity>('@app/self-custodial/analytics-identity');
    reporting = jest.requireActual<typeof ErrorReporting>('@app/utils/error-reporting');
  });
  if (!id || !reporting) throw new Error('modules did not load');
  return { id, reporting };
};

const settle = async () => {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
};

const deferred = () => {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release: () => release() };
};

const orderOf = (mock: jest.Mock, matcher: (args: unknown[]) => boolean): number => {
  const index = mock.mock.calls.findIndex(matcher);
  if (index < 0) throw new Error('call not found');
  return mock.mock.invocationCallOrder[index];
};

const userIdSetTo = (value: unknown) => (args: unknown[]) => args[0] === value;
const collectionSetTo = (value: boolean) => (args: unknown[]) => args[0] === value;

/** Every test starts from a clean Firebase and store. */
const resetMocks = () => {
  jest.clearAllMocks();
  mockStore.clear();
  mockInstanceId = () => Promise.resolve('install-uuid');
  mockCrashCollectionEnabled = true;
  /** mockReset also drops a once-implementation a test left unused. */
  mockSetCrashlyticsCollectionEnabled.mockReset();
  mockSetCrashlyticsCollectionEnabled.mockImplementation(switchCrashCollection);
  mockDeleteUnsentReports.mockReset();
  mockDeleteUnsentReports.mockImplementation(resolved);
  mockCheckForUnsentReports.mockReset();
  mockCheckForUnsentReports.mockImplementation(nothingHeld);
  [
    mockSetUserId,
    mockSetUserProperty,
    mockSetUserProperties,
    mockSetAnalyticsCollectionEnabled,
    mockResetAnalyticsData,
  ].forEach((mock) => {
    mock.mockImplementation(resolved);
  });
};

describe('analytics identity', () => {
  beforeEach(resetMocks);

  describe('identity transitions', () => {
    it('attaches the custodial identity on a custodial start without resetting', async () => {
      const id = freshModule();

      id.setCustodialIdentity(CUSTODIAL);
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();

      expect(mockResetAnalyticsData).not.toHaveBeenCalled();
      expect(mockSetUserId).toHaveBeenCalledWith('me-1');
      expect(mockSetUserProperty).toHaveBeenCalledWith('hasUsername', 'true');
      expect(mockSetUserProperty).toHaveBeenCalledWith('accountLevel', 'TWO');
      expect(mockSetUserProperty).toHaveBeenCalledWith('account_mode', 'custodial');
      expect(mockStore.get(SIDE_KEY)).toBe('custodial');
    });

    /** A custodial account with no username and no id yet: it says so, and sets no id. */
    it('attaches a custodial identity that has no username or id yet', async () => {
      const id = freshModule();

      id.setCustodialIdentity({ hasUsername: false, accountLevel: 'ZERO' });
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();

      expect(mockSetUserProperty).toHaveBeenCalledWith('hasUsername', 'false');
      expect(mockSetUserProperty).toHaveBeenCalledWith('accountLevel', 'ZERO');
      expect(mockSetUserId).not.toHaveBeenCalledWith(expect.any(String));
    });

    /** The identity arrives before any account has been named: it waits for the domain. */
    it('holds a custodial identity set before any domain is known', async () => {
      const id = freshModule();

      id.setCustodialIdentity(CUSTODIAL);
      await settle();

      expect(mockSetUserId).not.toHaveBeenCalled();
      expect(mockSetAnalyticsCollectionEnabled).not.toHaveBeenCalled();

      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();

      expect(mockSetUserId).toHaveBeenCalledWith('me-1');
    });

    it('stops telling a listener once it unsubscribes', async () => {
      const id = freshModule();
      const listener = jest.fn();
      const unsubscribe = id.onEnhancedIdentityApplied(listener);
      unsubscribe();

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();

      expect(id.isEnhancedIdentityApplied()).toBe(true);
      expect(listener).not.toHaveBeenCalled();
    });

    /** Non-identifying properties are best effort: a refusal is not an error. */
    it('swallows a shared property write that Firebase refuses', async () => {
      const id = freshModule();
      mockSetUserProperties.mockRejectedValueOnce(new Error('refused'));

      expect(() => id.setSharedUserProperties({ blinkInstance: 'Main' })).not.toThrow();
      await settle();

      expect(mockSetUserProperties).toHaveBeenCalledWith({ blinkInstance: 'Main' });
    });

    it('separates custodial from Enhanced before the per-install id is attached', async () => {
      const id = freshModule();
      id.setSharedUserProperties({ blinkInstance: 'Main' });
      id.setCustodialIdentity(CUSTODIAL);
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();
      jest.clearAllMocks();

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();

      const detached = orderOf(mockSetUserId, userIdSetTo(null));
      const cleared = orderOf(
        mockSetUserProperties,
        ([props]) =>
          (props as Record<string, unknown>).accountLevel === null &&
          (props as Record<string, unknown>).hasUsername === null,
      );
      const reset = mockResetAnalyticsData.mock.invocationCallOrder[0];
      const restored = orderOf(
        mockSetUserProperties,
        ([props]) => (props as Record<string, unknown>).blinkInstance === 'Main',
      );
      const attached = orderOf(mockSetUserId, userIdSetTo('install-uuid'));
      const enabled = orderOf(mockSetAnalyticsCollectionEnabled, collectionSetTo(true));

      expect(detached).toBeLessThan(reset);
      expect(cleared).toBeLessThan(reset);
      expect(reset).toBeLessThan(restored);
      expect(reset).toBeLessThan(attached);
      expect(attached).toBeLessThan(enabled);
      expect(mockSetUserId).not.toHaveBeenCalledWith('me-1');
      expect(mockStore.get(SIDE_KEY)).toBe('self_custodial');
    });

    it('separates again on the way back, then re-attaches the custodial id', async () => {
      const id = freshModule();
      id.setCustodialIdentity(CUSTODIAL);
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      jest.clearAllMocks();

      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();

      const reset = mockResetAnalyticsData.mock.invocationCallOrder[0];
      expect(reset).toBeLessThan(orderOf(mockSetUserId, userIdSetTo('me-1')));
    });

    it('holds a custodial identity that arrives while a self-custodial account is active', async () => {
      const id = freshModule();
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      jest.clearAllMocks();

      id.setCustodialIdentity(CUSTODIAL);
      await settle();

      expect(mockSetUserId).not.toHaveBeenCalledWith('me-1');
      expect(mockSetUserProperty).not.toHaveBeenCalledWith('accountLevel', 'TWO');
    });

    it('does not reset between Enhanced and Incognito, which are the same side', async () => {
      const id = freshModule();
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      jest.clearAllMocks();

      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      await settle();

      expect(mockResetAnalyticsData).not.toHaveBeenCalled();
      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
    });

    it.each([
      ['the last run ended custodial', 'custodial', 1],
      ['there is no record of the last run', undefined, 1],
      ['the last run was already self-custodial', 'self_custodial', 0],
    ])(
      'resets as needed on a self-custodial cold start where %s',
      async (_label, stored, resets) => {
        if (stored) mockStore.set(SIDE_KEY, stored);
        const id = freshModule();

        id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
        await settle();

        expect(mockResetAnalyticsData).toHaveBeenCalledTimes(resets);
        expect(mockSetUserId).toHaveBeenLastCalledWith('install-uuid');
      },
    );

    /** An unreadable record is no record: a self-custodial start separates, as on a fresh
     *  install. */
    it('resets a self-custodial cold start whose last-side record cannot be read', async () => {
      mockStore.set(SIDE_KEY, 'self_custodial');
      mockStoreRead.fails = true;
      try {
        const id = freshModule();

        id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
        await settle();

        expect(mockResetAnalyticsData).toHaveBeenCalledTimes(1);
      } finally {
        mockStoreRead.fails = false;
      }
    });

    it('does not reset a custodial cold start whose last run ended custodial', async () => {
      mockStore.set(SIDE_KEY, 'custodial');
      const id = freshModule();

      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();

      expect(mockResetAnalyticsData).not.toHaveBeenCalled();
    });
  });

  describe('closed domains', () => {
    it.each([
      ['Incognito', 'anon'],
      ['an unset mode', 'unset'],
    ] as const)('shuts collection for %s at once, detaching identity first', (_label, domain) => {
      const id = freshModule();

      id.setAnalyticsDomain(domain);

      const detached = orderOf(mockSetUserId, userIdSetTo(null));
      const disabled = orderOf(mockSetAnalyticsCollectionEnabled, collectionSetTo(false));
      expect(detached).toBeLessThan(disabled);
    });

    it('clears the Enhanced label when an unset account follows an Enhanced one', async () => {
      mockStore.set(SIDE_KEY, 'self_custodial');
      const id = freshModule();
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      jest.clearAllMocks();

      id.setAnalyticsDomain(id.AnalyticsDomain.Unset);
      await settle();

      expect(mockSetUserProperty).toHaveBeenCalledWith('account_mode', null);
      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
      expect(mockSetAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
    });

    it('never lets a slow Enhanced id land after a switch to Incognito', async () => {
      let releaseId: (value: string) => void = () => undefined;
      mockInstanceId = () =>
        new Promise((resolve) => {
          releaseId = resolve;
        });
      mockStore.set(SIDE_KEY, 'self_custodial');
      const id = freshModule();

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      releaseId('install-uuid');
      await settle();

      expect(mockSetUserId).not.toHaveBeenCalledWith('install-uuid');
      expect(mockSetAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
    });

    it('never re-enables collection from a transition step still in flight', async () => {
      mockStore.set(SIDE_KEY, 'self_custodial');
      const heldId = deferred();
      mockSetUserId.mockImplementation((...args: unknown[]) =>
        args[0] === 'install-uuid' ? heldId.promise : Promise.resolve(),
      );
      const id = freshModule();

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      heldId.release();
      await settle();

      expect(mockSetAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
    });

    it('fails closed when the per-install id cannot be read', async () => {
      mockInstanceId = () => Promise.reject(new Error('storage down'));
      mockStore.set(SIDE_KEY, 'self_custodial');
      const id = freshModule();

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();

      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
      expect(mockSetAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
      /** Failed into a closed domain, so the failure stays on the device too. */
      expect(mockRecordError).not.toHaveBeenCalled();
    });

    it('reports a failed transition while crash reporting is open', async () => {
      const id = freshModule();
      id.setCustodialIdentity(CUSTODIAL);
      mockSetUserProperty.mockImplementation(() =>
        Promise.reject(new Error('native property failed')),
      );

      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();

      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'native property failed' }),
      );
    });
  });

  describe('crash reporting', () => {
    it.each([
      ['Incognito', 'anon'],
      ['an unset mode', 'unset'],
    ] as const)('stops Crashlytics and its breadcrumbs at once for %s', (_label, domain) => {
      const { id, reporting } = freshModules();
      reporting.logBreadcrumb('before the switch');

      id.setAnalyticsDomain(domain);
      reporting.logBreadcrumb('after the switch');
      reporting.recordAppError(new Error('a defect'));

      expect(mockCrashLog).toHaveBeenCalledWith('before the switch');
      expect(mockCrashLog).not.toHaveBeenCalledWith('after the switch');
      expect(mockRecordError).not.toHaveBeenCalled();
      expect(mockSetCrashlyticsCollectionEnabled).toHaveBeenCalledWith(false);
    });

    it('turns collection back on once the launch is known to hold nothing', async () => {
      const { id, reporting } = freshModules();
      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      await settle();
      jest.clearAllMocks();

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();

      const checked = mockCheckForUnsentReports.mock.invocationCallOrder[0];
      const enabled = orderOf(mockSetCrashlyticsCollectionEnabled, collectionSetTo(true));
      expect(checked).toBeLessThan(enabled);
      expect(mockDeleteUnsentReports).not.toHaveBeenCalled();
      reporting.logBreadcrumb('enhanced again');
      expect(mockCrashLog).toHaveBeenCalledWith('enhanced again');
    });

    /** A launch after an Incognito session starts with collection off and that session's
     *  crash held. The SDK reports no deletion's end, and an enable that reaches its
     *  startup first sends the crash instead, so the launch deletes it and keeps crash
     *  reporting shut; the next one's own check is the proof it is gone. */
    it.each([
      ['Enhanced', 'enhanced'],
      ['the custodial account', 'custodial'],
    ] as const)(
      'deletes a crash held at launch and keeps collection off for %s',
      async (_label, domain) => {
        mockCrashCollectionEnabled = false;
        mockCheckForUnsentReports.mockResolvedValue(true);
        const { id, reporting } = freshModules();

        id.setCustodialIdentity(CUSTODIAL);
        id.setAnalyticsDomain(domain);
        await settle();
        reporting.logBreadcrumb('held launch');

        expect(mockDeleteUnsentReports).toHaveBeenCalled();
        expect(mockSetCrashlyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
        expect(mockCrashLog).not.toHaveBeenCalledWith('held launch');
        /** GA4 is not held back by it. */
        expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(true);
        expect(id.isEnhancedIdentityApplied()).toBe(domain === 'enhanced');
      },
    );

    it('keeps pending reports when collection was never off', async () => {
      const { id } = freshModules();

      id.setCustodialIdentity(CUSTODIAL);
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();

      expect(mockSetCrashlyticsCollectionEnabled).toHaveBeenCalledWith(true);
      expect(mockDeleteUnsentReports).not.toHaveBeenCalled();
    });

    it('keeps breadcrumbs shut until collection is back on', async () => {
      const { id, reporting } = freshModules();
      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      await settle();
      const held = deferred();
      mockSetCrashlyticsCollectionEnabled.mockImplementationOnce((enabled: boolean) =>
        held.promise.then(() => {
          mockCrashCollectionEnabled = enabled;
          return null;
        }),
      );

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      reporting.logBreadcrumb('while reopening');
      held.release();
      await settle();
      reporting.logBreadcrumb('reopened');

      expect(mockCrashLog).toHaveBeenCalledWith('reopened');
      expect(mockCrashLog).not.toHaveBeenCalledWith('while reopening');
    });

    it('still shuts GA4 when the Crashlytics switch throws', () => {
      const { id } = freshModules();
      mockSetCrashlyticsCollectionEnabled.mockImplementationOnce(() => {
        throw new Error('native module missing');
      });

      expect(() => id.setAnalyticsDomain(id.AnalyticsDomain.Anon)).not.toThrow();
      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenCalledWith(false);
    });

    it('shuts breadcrumbs before the switch has taken effect', async () => {
      const { id, reporting } = freshModules();
      id.setCustodialIdentity(CUSTODIAL);
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();
      /** The switch never lands, so only the gate itself can keep this out. */
      mockSetCrashlyticsCollectionEnabled.mockImplementation(() => new Promise(() => {}));

      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      reporting.logBreadcrumb('incognito');
      reporting.recordAppError(new Error('an incognito defect'));

      expect(mockCrashLog).not.toHaveBeenCalledWith('incognito');
      expect(mockRecordError).not.toHaveBeenCalled();
    });

    /** Reopening is three steps (release held reports, enable, reopen the gate), each behind a check that
     *  the request is still the latest. */
    describe('a switch back to Incognito while reopening', () => {
      const reopeningFromIncognito = async () => {
        const modules = freshModules();
        modules.id.setAnalyticsDomain(modules.id.AnalyticsDomain.Anon);
        await settle();
        jest.clearAllMocks();
        return modules;
      };

      it('stops at the held-report check, before collection is enabled', async () => {
        const { id, reporting } = await reopeningFromIncognito();
        const checking = deferred();
        mockCheckForUnsentReports.mockImplementationOnce(() => checking.promise.then(() => false));

        id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
        await settle();
        expect(mockCheckForUnsentReports).toHaveBeenCalledTimes(1);
        id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
        checking.release();
        await settle();
        reporting.logBreadcrumb('incognito again');

        expect(mockSetCrashlyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
        expect(mockCrashCollectionEnabled).toBe(false);
        expect(mockCrashLog).not.toHaveBeenCalledWith('incognito again');
      });

      it('never reopens the gate for an enable that finishes after it', async () => {
        const { id, reporting } = await reopeningFromIncognito();
        const enabling = deferred();
        mockSetCrashlyticsCollectionEnabled.mockImplementationOnce((enabled: boolean) =>
          enabling.promise.then(() => {
            mockCrashCollectionEnabled = enabled;
            return null;
          }),
        );
        id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
        await settle();
        expect(mockSetCrashlyticsCollectionEnabled).toHaveBeenLastCalledWith(true);

        id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
        /** Hold the Incognito run's first step, so what is seen next is the stale run's
         *  doing alone. */
        const closedRun = deferred();
        mockSetUserId.mockImplementationOnce(() => closedRun.promise);
        enabling.release();
        await settle();
        reporting.logBreadcrumb('after the stale enable');
        closedRun.release();
        await settle();

        expect(mockCrashLog).not.toHaveBeenCalledWith('after the stale enable');
        /** The enable landed after the shutdown's off; the Incognito run switches it back. */
        expect(mockSetCrashlyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
        expect(mockCrashCollectionEnabled).toBe(false);
      });
    });

    it("closes collection again when the shutdown's own switch was rejected", async () => {
      const { id } = freshModules();
      mockSetCrashlyticsCollectionEnabled.mockImplementationOnce(() =>
        Promise.reject(new Error('native switch failed')),
      );

      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      await settle();

      expect(mockSetCrashlyticsCollectionEnabled).toHaveBeenCalledTimes(2);
      expect(mockCrashCollectionEnabled).toBe(false);
    });

    it('keeps crash reporting shut when the held reports cannot be deleted', async () => {
      const { id, reporting } = freshModules();
      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      await settle();
      mockCheckForUnsentReports.mockResolvedValue(true);
      mockDeleteUnsentReports.mockImplementationOnce(() =>
        Promise.reject(new Error('delete failed')),
      );

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      reporting.logBreadcrumb('after a failed delete');

      /** Turning collection on would send the reports it could not delete. */
      expect(mockSetCrashlyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
      expect(mockCrashLog).not.toHaveBeenCalledWith('after a failed delete');
      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
    });

    it('keeps crash reporting shut when collection cannot be turned on', async () => {
      const { id, reporting } = freshModules();
      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      await settle();
      mockSetCrashlyticsCollectionEnabled.mockImplementationOnce(() =>
        Promise.reject(new Error('enable failed')),
      );

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      reporting.logBreadcrumb('after a failed enable');

      expect(mockCrashLog).not.toHaveBeenCalledWith('after a failed enable');
      expect(id.isEnhancedIdentityApplied()).toBe(false);
      expect(mockCrashCollectionEnabled).toBe(false);
    });

    it('starts closed when the last run ended with collection off', async () => {
      mockCrashCollectionEnabled = false;
      const { id, reporting } = freshModules();

      reporting.logBreadcrumb('before any domain');
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();
      reporting.logBreadcrumb('custodial');

      expect(mockCrashLog).toHaveBeenCalledWith('custodial');
      expect(mockCrashLog).not.toHaveBeenCalledWith('before any domain');
    });
  });

  describe('the custodial domain', () => {
    it('is reported only once custodial has been requested, and not after a switch away', () => {
      const id = freshModule();
      const before = id.isCustodialAnalyticsDomain();

      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      const custodial = id.isCustodialAnalyticsDomain();
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);

      expect([before, custodial, id.isCustodialAnalyticsDomain()]).toEqual([false, true, false]);
    });
  });

  describe('the Enhanced-applied signal', () => {
    const listen = (id: typeof AnalyticsIdentity) => {
      const listener = jest.fn();
      id.onEnhancedIdentityApplied(listener);
      return listener;
    };

    it('reports a listener that throws, and still tells the others', async () => {
      const id = freshModule();
      id.onEnhancedIdentityApplied(() => {
        throw new Error('listener blew up');
      });
      const listener = listen(id);

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'listener blew up' }),
      );
    });

    it('is given once the reset, the per-install id and collection are all in place', async () => {
      const id = freshModule();
      id.setCustodialIdentity(CUSTODIAL);
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();
      const heldReset = deferred();
      mockResetAnalyticsData.mockImplementation(() => heldReset.promise);
      const listener = listen(id);

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      expect(id.isEnhancedIdentityApplied()).toBe(false);
      expect(listener).not.toHaveBeenCalled();

      heldReset.release();
      await settle();

      expect(id.isEnhancedIdentityApplied()).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.invocationCallOrder[0]).toBeGreaterThan(
        orderOf(mockSetUserId, userIdSetTo('install-uuid')),
      );
      expect(listener.mock.invocationCallOrder[0]).toBeGreaterThan(
        orderOf(mockSetAnalyticsCollectionEnabled, collectionSetTo(true)),
      );
    });

    it('is withdrawn the moment another domain is requested', async () => {
      mockStore.set(SIDE_KEY, 'self_custodial');
      const id = freshModule();
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      expect(id.isEnhancedIdentityApplied()).toBe(true);

      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);

      expect(id.isEnhancedIdentityApplied()).toBe(false);
    });

    it('is not given when a step of the transition is rejected', async () => {
      const id = freshModule();
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();
      mockResetAnalyticsData.mockImplementation(() =>
        Promise.reject(new Error('native reset failed')),
      );
      const listener = listen(id);

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();

      expect(listener).not.toHaveBeenCalled();
      expect(id.isEnhancedIdentityApplied()).toBe(false);
      expect(mockSetUserId).not.toHaveBeenCalledWith('install-uuid');
      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
      expect(mockRecordError).not.toHaveBeenCalled();
    });

    it('is not given for a superseded transition, only for the one that replaced it', async () => {
      mockStore.set(SIDE_KEY, 'self_custodial');
      const heldId = deferred();
      mockSetUserId.mockImplementation((...args: unknown[]) =>
        args[0] === 'install-uuid' ? heldId.promise : Promise.resolve(),
      );
      const id = freshModule();
      const listener = listen(id);

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      /** Away and straight back while the first run waits on a step: the same domain,
       *  but a newer request. */
      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      mockSetUserId.mockImplementation(resolved);
      heldId.release();
      await settle();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(true);
    });
  });

  describe('shutdowns and later transitions', () => {
    it('lets a held Incognito shutdown finish before Enhanced is applied again', async () => {
      mockStore.set(SIDE_KEY, 'self_custodial');
      const id = freshModule();
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      const heldShutdown = deferred();
      mockSetAnalyticsCollectionEnabled.mockImplementation((...args: unknown[]) =>
        args[0] === false ? heldShutdown.promise : Promise.resolve(),
      );
      jest.clearAllMocks();

      id.setAnalyticsDomain(id.AnalyticsDomain.Anon);
      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      expect(mockSetAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
      expect(id.isEnhancedIdentityApplied()).toBe(false);

      heldShutdown.release();
      await settle();

      expect(mockSetAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(true);
      expect(mockSetUserId).toHaveBeenLastCalledWith('install-uuid');
      expect(id.isEnhancedIdentityApplied()).toBe(true);
    });

    it("lets a failed transition's cleanup finish before a retry begins", async () => {
      const id = freshModule();
      id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
      await settle();
      mockResetAnalyticsData.mockImplementationOnce(() =>
        Promise.reject(new Error('native reset failed')),
      );
      const heldCleanup = deferred();
      mockSetAnalyticsCollectionEnabled.mockImplementation((...args: unknown[]) =>
        args[0] === false ? heldCleanup.promise : Promise.resolve(),
      );
      jest.clearAllMocks();

      id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
      await settle();
      /** A retry arrives while the failed run's cleanup is still outstanding. */
      id.setCustodialIdentity(CUSTODIAL);
      await settle();
      expect(mockSetAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(true);

      heldCleanup.release();
      await settle();

      const cleanedUp = orderOf(mockSetAnalyticsCollectionEnabled, collectionSetTo(false));
      const reopened = orderOf(mockSetAnalyticsCollectionEnabled, collectionSetTo(true));
      expect(cleanedUp).toBeLessThan(reopened);
      expect(id.isEnhancedIdentityApplied()).toBe(true);
    });
  });
});

describe('custodial-era events', () => {
  beforeEach(resetMocks);

  const custodialApplied = async () => {
    const id = freshModule();
    id.setCustodialIdentity(CUSTODIAL);
    id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
    await settle();
    return id;
  };

  it('sends at once while the custodial identity is applied', async () => {
    const id = await custodialApplied();
    const send = jest.fn();

    id.reportCustodialEvent(send);

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('holds one made mid-transition until the custodial identity is applied', async () => {
    const id = freshModule();
    const heldId = deferred();
    mockSetUserId.mockImplementation((...args: unknown[]) =>
      args[0] === 'me-1' ? heldId.promise : Promise.resolve(),
    );
    id.setCustodialIdentity(CUSTODIAL);
    id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
    await settle();
    const send = jest.fn();

    id.reportCustodialEvent(send);
    await settle();
    expect(send).not.toHaveBeenCalled();

    heldId.release();
    await settle();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.invocationCallOrder[0]).toBeGreaterThan(
      orderOf(mockSetAnalyticsCollectionEnabled, collectionSetTo(true)),
    );
  });

  it('drops one made for a self-custodial account', async () => {
    const id = freshModule();
    id.setAnalyticsDomain(id.AnalyticsDomain.Enhanced);
    const send = jest.fn();

    id.reportCustodialEvent(send);
    await settle();
    id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
    await settle();

    expect(send).not.toHaveBeenCalled();
  });

  /** A repeat request starts a new transition; what the old one held is not its own. */
  it('drops what an overtaken request held, even when the next is custodial too', async () => {
    const id = freshModule();
    const heldReset = deferred();
    mockStore.set(SIDE_KEY, 'self_custodial');
    mockResetAnalyticsData.mockImplementation(() => heldReset.promise);
    id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
    await settle();
    const send = jest.fn();

    id.reportCustodialEvent(send);
    id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
    heldReset.release();
    await settle();

    expect(send).not.toHaveBeenCalled();
  });

  it('drops one held past five minutes', async () => {
    const id = freshModule();
    const heldId = deferred();
    mockSetUserId.mockImplementation((...args: unknown[]) =>
      args[0] === 'me-1' ? heldId.promise : Promise.resolve(),
    );
    id.setCustodialIdentity(CUSTODIAL);
    id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
    await settle();
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const stale = jest.fn();
    const fresh = jest.fn();

    id.reportCustodialEvent(stale);
    clock.mockReturnValue(now + 4 * 60 * 1000);
    id.reportCustodialEvent(fresh);
    clock.mockReturnValue(now + 5 * 60 * 1000 + 1);
    heldId.release();
    await settle();
    clock.mockRestore();

    expect(stale).not.toHaveBeenCalled();
    expect(fresh).toHaveBeenCalledTimes(1);
  });

  it('holds at most 50, dropping the oldest', async () => {
    const id = freshModule();
    const heldId = deferred();
    mockSetUserId.mockImplementation((...args: unknown[]) =>
      args[0] === 'me-1' ? heldId.promise : Promise.resolve(),
    );
    id.setCustodialIdentity(CUSTODIAL);
    id.setAnalyticsDomain(id.AnalyticsDomain.Custodial);
    await settle();
    const sends = Array.from({ length: 51 }, () => jest.fn());

    for (const send of sends) id.reportCustodialEvent(send);
    heldId.release();
    await settle();

    expect(sends[0]).not.toHaveBeenCalled();
    for (const send of sends.slice(1)) expect(send).toHaveBeenCalledTimes(1);
  });
});

import { computeSecurityScore, useSecurityScore } from '@app/hooks/use-security-score';
import type { SecuritySignalDescriptor } from '@app/types/security-score.types';
import { renderHook } from '@testing-library/react-native';

const mockSelfCustodialSignals = jest.fn();
const mockCustodialSignals = jest.fn();
const mockAlwaysHideBalance = jest.fn();

jest.mock('@app/self-custodial/hooks/use-security-signals', () => ({
  useSelfCustodialSecuritySignals: () => mockSelfCustodialSignals(),
}));

jest.mock('@app/custodial/hooks/use-security-signals', () => ({
  useCustodialSecuritySignals: () => mockCustodialSignals(),
}));

jest.mock('@app/hooks/use-hide-balance-setting', () => ({
  useHideBalanceSetting: () => ({
    alwaysHideBalance: mockAlwaysHideBalance(),
    setAlwaysHideBalance: jest.fn(),
  }),
}));

const NO_LOCK = { isBiometricsEnabled: false, isPinEnabled: false };

const signal = (key: SecuritySignalDescriptor['key'], done = false): SecuritySignalDescriptor => ({
  key,
  done,
  retriggerable: false,
});

describe('computeSecurityScore', () => {
  it('scores below half as low, below full as medium, full as high', () => {
    const two = [signal('appLock'), signal('hideBalance', true)];

    expect(computeSecurityScore([signal('appLock')]).level).toBe('low');
    expect(computeSecurityScore(two)).toMatchObject({
      done: 1,
      total: 2,
      level: 'medium',
    });
    expect(computeSecurityScore([signal('appLock', true), signal('hideBalance', true)]).level).toBe(
      'high',
    );
    expect(
      computeSecurityScore([
        signal('cloudBackup'),
        signal('manualBackup'),
        signal('appLock', true),
        signal('hideBalance'),
      ]).level,
    ).toBe('low');
  });

  it('scores an empty signal list as 0/0 low, not NaN', () => {
    expect(computeSecurityScore([])).toMatchObject({ done: 0, total: 0, level: 'low' });
  });
});

describe('useSecurityScore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelfCustodialSignals.mockReturnValue(null);
    mockCustodialSignals.mockReturnValue(null);
    mockAlwaysHideBalance.mockReturnValue(false);
  });

  it('returns null when neither mode contributes: no active account', async () => {
    const { result } = await renderHook(() => useSecurityScore(NO_LOCK));

    expect(result.current).toBeNull();
  });

  it('puts self-custodial signals before the shared device signals', async () => {
    mockSelfCustodialSignals.mockReturnValue([
      { key: 'manualBackup', done: true, retriggerable: true },
      { key: 'cloudBackup', done: false, retriggerable: true },
    ]);

    const { result } = await renderHook(() => useSecurityScore(NO_LOCK));

    expect(result.current?.signals.map((s) => s.key)).toEqual([
      'manualBackup',
      'cloudBackup',
      'appLock',
      'hideBalance',
    ]);
    expect(result.current?.done).toBe(1);
    expect(result.current?.total).toBe(4);
  });

  it('puts custodial signals before the shared device signals', async () => {
    mockCustodialSignals.mockReturnValue([signal('twoFactor', true), signal('emailVerified')]);

    const { result } = await renderHook(() => useSecurityScore(NO_LOCK));

    expect(result.current?.signals.map((s) => s.key)).toEqual([
      'twoFactor',
      'emailVerified',
      'appLock',
      'hideBalance',
    ]);
  });

  it('scores a level-0 custodial account on device signals alone', async () => {
    mockCustodialSignals.mockReturnValue([]);

    const { result } = await renderHook(() =>
      useSecurityScore({ isBiometricsEnabled: true, isPinEnabled: false }),
    );

    expect(result.current).toMatchObject({ done: 1, total: 2, level: 'medium' });
  });

  it('reaches high on a level-0 custodial account with both device signals', async () => {
    mockCustodialSignals.mockReturnValue([]);
    mockAlwaysHideBalance.mockReturnValue(true);

    const { result } = await renderHook(() =>
      useSecurityScore({ isBiometricsEnabled: false, isPinEnabled: true }),
    );

    expect(result.current).toMatchObject({ done: 2, total: 2, level: 'high' });
  });

  it('treats either biometrics or PIN as app lock', async () => {
    mockCustodialSignals.mockReturnValue([]);

    const { result: biometric } = await renderHook(() =>
      useSecurityScore({ isBiometricsEnabled: true, isPinEnabled: false }),
    );
    const { result: pin } = await renderHook(() =>
      useSecurityScore({ isBiometricsEnabled: false, isPinEnabled: true }),
    );

    expect(biometric.current?.signals.find((s) => s.key === 'appLock')?.done).toBe(true);
    expect(pin.current?.signals.find((s) => s.key === 'appLock')?.done).toBe(true);
  });

  /** The setting moved out of the Apollo cache and into PersistentState (#4124),
   *  so the signal follows the persisted value rather than a query result. */
  it('scores hide balance from the persisted setting', async () => {
    mockCustodialSignals.mockReturnValue([]);

    const { result: off } = await renderHook(() => useSecurityScore(NO_LOCK));
    mockAlwaysHideBalance.mockReturnValue(true);
    const { result: on } = await renderHook(() => useSecurityScore(NO_LOCK));

    expect(off.current?.signals.find((s) => s.key === 'hideBalance')?.done).toBe(false);
    expect(on.current?.signals.find((s) => s.key === 'hideBalance')?.done).toBe(true);
  });
});

import {
  MigrationBlockerProvider,
  useMigrationBlocker,
} from '@app/screens/account-migration/hooks/use-migration-blocker';
import { renderHook } from '@testing-library/react-native';

let mockFeatureFlags = {
  nonCustodialEnabled: true,
  remoteConfigReady: true,
  isNonCustodialFlagSettled: true,
};

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useFeatureFlags: () => mockFeatureFlags,
}));

let mockGateArmed = false;
let mockMigrationLocked = false;

jest.mock('@app/screens/account-migration/hooks/use-wind-down-gate-armed', () => ({
  useWindDownGateArmed: () => mockGateArmed,
}));

jest.mock('@app/screens/account-migration/hooks/use-migration-lock', () => ({
  useMigrationLock: () => ({ isLocked: mockMigrationLocked, loading: false }),
}));

/** Rendered through the provider, so the test reads the one shared answer both consumers
 *  get rather than a private computation. */
const renderBlocker = async () =>
  renderHook(() => useMigrationBlocker(), { wrapper: MigrationBlockerProvider });

describe('useMigrationBlocker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGateArmed = false;
    mockMigrationLocked = false;
    mockFeatureFlags = {
      nonCustodialEnabled: true,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };
  });

  it('stays hidden before the gate arms, since the pre-deadline nudge is the home bulletin', async () => {
    const { result } = await renderBlocker();

    expect(result.current.isVisible).toBe(false);
  });

  it('blocks the app once the post-deadline gate arms', async () => {
    mockGateArmed = true;

    const { result } = await renderBlocker();

    expect(result.current.isVisible).toBe(true);
  });

  it('stays hidden while the self-custodial kill-switch is off, even with the gate armed', async () => {
    mockGateArmed = true;
    mockFeatureFlags = {
      nonCustodialEnabled: false,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };

    const { result } = await renderBlocker();

    expect(result.current.isVisible).toBe(false);
  });

  it('keeps the gate blocking while the remote config has not settled yet', async () => {
    mockGateArmed = true;
    mockFeatureFlags = {
      nonCustodialEnabled: false,
      remoteConfigReady: false,
      isNonCustodialFlagSettled: false,
    };

    const { result } = await renderBlocker();

    expect(result.current.isVisible).toBe(true);
  });

  /**
   * The lock is what makes the point of no return real: it comes from the server, so it
   * survives a reinstall that wipes the checkpoint, and it blocks whatever phase the
   * wind-down is in, because a migration under way is emptying the custodial account.
   */
  it('blocks the app for a migration the server has locked, before any deadline', async () => {
    mockMigrationLocked = true;

    const { result } = await renderBlocker();

    expect(result.current.isVisible).toBe(true);
  });

  /** A locked user cannot finish a migration whose destination stack is switched off, so
   *  the emergency kill-switch outranks the lock exactly as it outranks the gate. */
  it('stays hidden while the self-custodial kill-switch is off, even when locked', async () => {
    mockMigrationLocked = true;
    mockFeatureFlags = {
      nonCustodialEnabled: false,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };

    const { result } = await renderBlocker();

    expect(result.current.isVisible).toBe(false);
  });

  /** Without a provider the context default holds, so a stray consumer reads the app as not
   *  blocked rather than crashing. */
  it('defaults to not visible without a provider', async () => {
    mockGateArmed = true;

    const { result } = await renderHook(() => useMigrationBlocker());

    expect(result.current.isVisible).toBe(false);
  });
});

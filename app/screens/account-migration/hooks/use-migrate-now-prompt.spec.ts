import {
  useMigrateNowPrompt,
  useMigrateNowRemedy,
} from '@app/screens/account-migration/hooks/use-migrate-now-prompt';
import { AccountType } from '@app/types/wallet';
import { type WindDown, WindDownReason, WindDownStatus } from '@app/types/wind-down';
import { act, renderHook } from '@testing-library/react-native';

let mockFeatureFlags = {
  nonCustodialEnabled: true,
  remoteConfigReady: true,
  isNonCustodialFlagSettled: true,
};

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useFeatureFlags: () => mockFeatureFlags,
}));

let mockActiveAccount: { id: string; type: string } | undefined;
let mockOwnerId: string | null = 'custodial-1';

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

jest.mock('@app/screens/account-migration/hooks/use-custodial-owner-id', () => ({
  useCustodialOwnerId: () => ({ ownerId: mockOwnerId, loading: false }),
}));

/** A synthetic affected wind-down; each test swaps `status` on top of it. */
const affectedWindDown: WindDown = {
  status: WindDownStatus.ReceiveDisabled,
  reason: WindDownReason.Region,
  receiveDisabledAt: 1_790_000_000,
  finalDeadline: 1_790_100_000,
  gateArmsAt: 1_790_200_000,
  timezone: 'Europe/Paris',
};

let mockStatus: WindDownStatus | null = WindDownStatus.ReceiveDisabled;

let mockIsPending = false;

const mockUseWindDownStatus = jest.fn(() => ({
  windDown: mockStatus === null ? null : { ...affectedWindDown, status: mockStatus },
  isPending: mockIsPending,
}));
jest.mock('@app/screens/account-migration/hooks/use-wind-down-status', () => ({
  useWindDownStatus: () => mockUseWindDownStatus(),
}));

describe('useMigrateNowRemedy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFeatureFlags = {
      nonCustodialEnabled: true,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };
    mockActiveAccount = { id: 'custodial-1', type: AccountType.Custodial };
    mockStatus = WindDownStatus.ReceiveDisabled;
    mockIsPending = false;
  });

  it('is due once receiving is disabled and the self-custodial stack is on', async () => {
    const { result } = await renderHook(() => useMigrateNowRemedy());

    expect(result.current.isDue).toBe(true);
    expect(result.current.isPending).toBe(false);
  });

  it('is not due before the cutoff, nor while the self-custodial stack is off', async () => {
    mockStatus = WindDownStatus.PreCutoff;
    expect((await renderHook(() => useMigrateNowRemedy())).result.current.isDue).toBe(false);

    mockStatus = WindDownStatus.ReceiveDisabled;
    mockFeatureFlags = {
      nonCustodialEnabled: false,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };
    expect((await renderHook(() => useMigrateNowRemedy())).result.current.isDue).toBe(false);
  });
});

describe('useMigrateNowPrompt', () => {
  beforeEach(() => {
    mockActiveAccount = { id: 'custodial-1', type: 'custodial' };
    mockOwnerId = 'custodial-1';
    mockStatus = WindDownStatus.ReceiveDisabled;
    mockIsPending = false;
    mockFeatureFlags = {
      nonCustodialEnabled: true,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };
  });

  it('reports the wind-down as pending while the server has not answered', async () => {
    mockStatus = null;
    mockIsPending = true;

    const { result } = await renderHook(() => useMigrateNowPrompt());

    expect(result.current.isPending).toBe(true);
    expect(result.current.isVisible).toBe(false);
  });

  it('prompts a custodial account once the server disables receiving', async () => {
    const { result } = await renderHook(() => useMigrateNowPrompt());

    expect(result.current.isPending).toBe(false);
    expect(result.current.isVisible).toBe(true);
    expect(result.current.canReopen).toBe(true);
    expect(result.current.deadlineTimestamp).toBe(affectedWindDown.finalDeadline);
    expect(result.current.timezone).toBe(affectedWindDown.timezone);
    expect(result.current.reason).toBe(affectedWindDown.reason);
  });

  it('stays quiet before the receive cutoff', async () => {
    mockStatus = WindDownStatus.PreCutoff;

    const { result } = await renderHook(() => useMigrateNowPrompt());

    expect(result.current.isVisible).toBe(false);
    expect(result.current.canReopen).toBe(false);
  });

  it('stays quiet once the gate closes, where the blocker takes over', async () => {
    mockStatus = WindDownStatus.GatedClosed;

    const { result } = await renderHook(() => useMigrateNowPrompt());

    expect(result.current.isVisible).toBe(false);
  });

  it('stays quiet for an account the wind-down does not affect', async () => {
    mockStatus = null;

    const { result } = await renderHook(() => useMigrateNowPrompt());

    expect(result.current.isVisible).toBe(false);
    expect(result.current.canReopen).toBe(false);
  });

  it('never prompts a self-custodial account', async () => {
    mockActiveAccount = { id: 'sc-1', type: AccountType.SelfCustodial };

    const { result } = await renderHook(() => useMigrateNowPrompt());

    expect(result.current.isVisible).toBe(false);
  });

  it('hides for the session once dismissed', async () => {
    const { result } = await renderHook(() => useMigrateNowPrompt());

    await act(() => {
      result.current.dismissForSession();
    });

    expect(result.current.isVisible).toBe(false);
    expect(result.current.canReopen).toBe(true);
  });

  it('prompts again when reopened after a dismissal', async () => {
    const { result } = await renderHook(() => useMigrateNowPrompt());

    await act(() => {
      result.current.dismissForSession();
    });
    await act(() => {
      result.current.reopen();
    });

    expect(result.current.isVisible).toBe(true);
  });

  it('does not carry a dismissal across an account switch', async () => {
    const { result, rerender } = await renderHook(() => useMigrateNowPrompt());

    await act(() => {
      result.current.dismissForSession();
    });
    expect(result.current.isVisible).toBe(false);

    mockActiveAccount = { id: 'custodial-2', type: 'custodial' };
    mockOwnerId = 'custodial-2';
    await rerender({});

    expect(result.current.isVisible).toBe(true);
  });

  it('cannot reopen while the self-custodial flag is off, so the home falls back to a toast', async () => {
    mockFeatureFlags = {
      nonCustodialEnabled: false,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };

    const { result } = await renderHook(() => useMigrateNowPrompt());

    expect(result.current.isVisible).toBe(false);
    expect(result.current.canReopen).toBe(false);
  });
});

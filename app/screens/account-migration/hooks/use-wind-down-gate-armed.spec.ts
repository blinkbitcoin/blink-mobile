import { useWindDownGateArmed } from '@app/screens/account-migration/hooks/use-wind-down-gate-armed';
import { AccountType } from '@app/types/wallet';
import { WindDownStatus } from '@app/types/wind-down';
import { renderHook } from '@testing-library/react-native';

let mockAccountType: AccountType = AccountType.Custodial;

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: { type: mockAccountType } }),
}));

let mockStatus: WindDownStatus | null = WindDownStatus.PreCutoff;

jest.mock('@app/screens/account-migration/hooks/use-wind-down-status', () => ({
  useWindDownStatus: () => ({
    windDown: mockStatus === null ? null : { status: mockStatus },
    isPending: false,
  }),
}));

describe('useWindDownGateArmed', () => {
  beforeEach(() => {
    mockAccountType = AccountType.Custodial;
    mockStatus = WindDownStatus.PreCutoff;
  });

  it('arms for a custodial account once the server reports the closure', async () => {
    mockStatus = WindDownStatus.GatedClosed;

    const { result } = await renderHook(() => useWindDownGateArmed());

    expect(result.current).toBe(true);
  });

  it('stays unarmed before the closure', async () => {
    const { result } = await renderHook(() => useWindDownGateArmed());

    expect(result.current).toBe(false);
  });

  it('stays unarmed for an account the wind-down does not affect', async () => {
    mockStatus = null;

    const { result } = await renderHook(() => useWindDownGateArmed());

    expect(result.current).toBe(false);
  });

  it('never arms for a self-custodial account', async () => {
    mockAccountType = AccountType.SelfCustodial;
    mockStatus = WindDownStatus.GatedClosed;

    const { result } = await renderHook(() => useWindDownGateArmed());

    expect(result.current).toBe(false);
  });
});
